using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class CheckoutTests
{
    private static async Task<CreateLoanRequest> Seed(TestAppFactory factory)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        var book = new BookEntity { Id = Guid.NewGuid(), CopyNumber = "B1", Title = "Bog", Author = "Forfatter" };
        var borrower = new BorrowerEntity { Id = Guid.NewGuid(), StudentNumber = "E1", Name = "Elev" };
        db.Books.Add(book);
        db.Borrowers.Add(borrower);
        await db.SaveChangesAsync();
        return new(book.Id, borrower.Id);
    }

    [Fact]
    public async Task CreatesLoanWithServerTime()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var request = await Seed(factory);
        var before = DateTimeOffset.UtcNow;
        var response = await client.PostAsJsonAsync("/api/loans", request);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var loan = (await response.Content.ReadFromJsonAsync<Loan>())!;
        Assert.Equal(request.BookId, loan.BookId);
        Assert.Equal(request.BorrowerId, loan.BorrowerId);
        Assert.Null(loan.ReturnedAt);
        Assert.InRange(loan.BorrowedAt, before, DateTimeOffset.UtcNow);
    }

    [Fact]
    public async Task RejectsInvalidAndUnknownReferences()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var valid = await Seed(factory);
        foreach (var json in new[] {
            "{\"bookId\":\"invalid\",\"borrowerId\":\"" + valid.BorrowerId + "\"}",
            "{\"bookId\":\"" + valid.BookId + "\",\"borrowerId\":\"invalid\"}" })
        {
            using var body = new StringContent(json, System.Text.Encoding.UTF8, "application/json");
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsync("/api/loans", body)).StatusCode);
        }
        foreach (var request in new[] { valid with { BookId = Guid.Empty }, valid with { BorrowerId = Guid.Empty } })
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/loans", request)).StatusCode);
        foreach (var request in new[] { valid with { BookId = Guid.NewGuid() }, valid with { BorrowerId = Guid.NewGuid() } })
            Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsJsonAsync("/api/loans", request)).StatusCode);
        using var scope = factory.Services.CreateScope();
        Assert.Empty(await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Loans.ToListAsync());
    }

    [Fact]
    public async Task ConcurrentRequestsAndRepeatCreateOnlyOneActiveLoan()
    {
        using var factory = new TestAppFactory();
        using var first = factory.CreateClient();
        using var second = factory.CreateClient();
        var request = await Seed(factory);
        var responses = await Task.WhenAll(first.PostAsJsonAsync("/api/loans", request), second.PostAsJsonAsync("/api/loans", request));
        Assert.Single(responses.Where(x => x.StatusCode == HttpStatusCode.Created));
        Assert.Single(responses.Where(x => x.StatusCode == HttpStatusCode.Conflict));
        Assert.Equal(HttpStatusCode.Conflict, (await first.PostAsJsonAsync("/api/loans", request)).StatusCode);
        using var scope = factory.Services.CreateScope();
        Assert.Single(await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Loans.Where(x => x.ReturnedAt == null).ToListAsync());
    }
}
