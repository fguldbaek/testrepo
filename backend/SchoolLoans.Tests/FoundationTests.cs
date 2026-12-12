using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Data;

namespace SchoolLoans.Tests;

public class FoundationTests
{
    [Fact]
    public async Task HealthSupportsConcurrentRequests()
    {
        await using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var responses = await Task.WhenAll(Enumerable.Range(0, 8)
            .Select(_ => client.GetAsync("/api/health")));
        foreach (var response in responses)
        {
            using (response)
            {
                Assert.Equal(HttpStatusCode.OK, response.StatusCode);
                using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
                Assert.Equal("ok", body.RootElement.GetProperty("status").GetString());
            }
        }
    }

    [Fact]
    public async Task ContextsHaveSeparateConnectionsAndShareOnlyTheirFactoryDatabase()
    {
        await using var first = new TestAppFactory();
        await using var second = new TestAppFactory();
        using var firstClient = first.CreateClient();
        using var secondClient = second.CreateClient();
        using var scopeA = first.Services.CreateScope();
        using var scopeB = first.Services.CreateScope();
        using var scopeC = second.Services.CreateScope();
        var a = scopeA.ServiceProvider.GetRequiredService<SchoolDbContext>();
        var b = scopeB.ServiceProvider.GetRequiredService<SchoolDbContext>();
        var c = scopeC.ServiceProvider.GetRequiredService<SchoolDbContext>();
        Assert.NotSame(a.Database.GetDbConnection(), b.Database.GetDbConnection());
        a.Books.Add(new Book { CopyNumber = "A1", Title = "Bog", Author = "Forfatter" });
        await a.SaveChangesAsync();
        var counts = await Task.WhenAll(a.Books.CountAsync(), b.Books.CountAsync(), c.Books.CountAsync());
        Assert.Equal(new[] { 1, 1, 0 }, counts);
    }

    [Fact]
    public async Task DatabaseAllowsOnlyOneActiveLoanAndPreservesHistory()
    {
        await using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        var book = new Book { CopyNumber = "A1", Title = "Bog", Author = "Forfatter" };
        var borrower = new Borrower { StudentNumber = "E1", Name = "Elev" };
        db.AddRange(book, borrower);
        await db.SaveChangesAsync();
        var original = new Loan
        {
            BookId = book.Id, BorrowerId = borrower.Id, BorrowedAt = DateTimeOffset.UtcNow
        };
        db.Loans.Add(original);
        await db.SaveChangesAsync();
        var duplicate = new Loan
        {
            BookId = book.Id, BorrowerId = borrower.Id, BorrowedAt = DateTimeOffset.UtcNow
        };
        db.Loans.Add(duplicate);
        await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
        db.Entry(duplicate).State = EntityState.Detached;
        original.ReturnedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync();
        db.Loans.Add(duplicate);
        await db.SaveChangesAsync();
        Assert.Equal(2, await db.Loans.CountAsync());
        Assert.Equal(1, await db.Loans.CountAsync(loan => loan.ReturnedAt == null));
    }
}
