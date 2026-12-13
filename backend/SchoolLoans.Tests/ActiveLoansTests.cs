using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class ActiveLoansTests
{
    private static async Task<LoanEntity[]> SeedAsync(TestAppFactory factory)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        var book = new BookEntity
        {
            Id = Guid.NewGuid(), CopyNumber = "B-17", Title = "Skolens bog", Author = "Forfatter"
        };
        var borrower = new BorrowerEntity
        {
            Id = Guid.NewGuid(), StudentNumber = "E-12", Name = "Elev Navn"
        };
        var time = DateTimeOffset.Parse("2026-01-02T10:15:00Z");
        var returned = new LoanEntity
        {
            Id = Guid.NewGuid(), BookId = book.Id, BorrowerId = borrower.Id,
            BorrowedAt = time.AddDays(-1), ReturnedAt = time
        };
        var active = new LoanEntity
        {
            Id = Guid.NewGuid(), BookId = book.Id, BorrowerId = borrower.Id,
            BorrowedAt = time, ReturnedAt = null
        };
        db.Books.Add(book);
        db.Borrowers.Add(borrower);
        db.Loans.AddRange(returned, active);
        await db.SaveChangesAsync();
        return [returned, active];
    }

    [Fact]
    public async Task ReturnsOnlyActiveLoansWithExactRelationsAndUtcTime()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var seeded = await SeedAsync(factory);
        using var response = await client.GetAsync("/api/loans?active=true");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var loans = await response.Content.ReadFromJsonAsync<Loan[]>();
        var loan = Assert.Single(Assert.IsType<Loan[]>(loans));
        Assert.Equal(seeded[1].Id, loan.Id);
        Assert.Equal(seeded[1].BookId, loan.BookId);
        Assert.Equal(seeded[1].BorrowerId, loan.BorrowerId);
        Assert.Equal(seeded[1].BorrowedAt, loan.BorrowedAt);
        Assert.Equal(TimeSpan.Zero, loan.BorrowedAt.Offset);
        Assert.Null(loan.ReturnedAt);
    }

    [Fact]
    public async Task ReturnedLoanIsImmediatelyExcludedFromActiveLoans()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var seeded = await SeedAsync(factory);

        using var beforeResponse = await client.GetAsync("/api/loans?active=true");
        Assert.Equal(HttpStatusCode.OK, beforeResponse.StatusCode);
        var before = await beforeResponse.Content.ReadFromJsonAsync<Loan[]>();
        Assert.Equal(seeded[1].Id, Assert.Single(Assert.IsType<Loan[]>(before)).Id);

        using var returnResponse = await client.PostAsync($"/api/loans/{seeded[1].Id}/return", null);
        Assert.Equal(HttpStatusCode.OK, returnResponse.StatusCode);
        var returned = Assert.IsType<Loan>(await returnResponse.Content.ReadFromJsonAsync<Loan>());
        Assert.Equal(seeded[1].Id, returned.Id);
        Assert.NotNull(returned.ReturnedAt);

        using var afterResponse = await client.GetAsync("/api/loans?active=true");
        Assert.Equal(HttpStatusCode.OK, afterResponse.StatusCode);
        var after = await afterResponse.Content.ReadFromJsonAsync<Loan[]>();
        Assert.Empty(Assert.IsType<Loan[]>(after));
    }

    [Fact]
    public async Task EmptyDatabaseReturnsEmptyArray()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var response = await client.GetAsync("/api/loans?active=true");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Empty((await response.Content.ReadFromJsonAsync<Loan[]>())!);
    }

    [Fact]
    public async Task RepeatedConcurrentReadsDoNotChangeLoans()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var seeded = await SeedAsync(factory);
        var results = await Task.WhenAll(
            client.GetFromJsonAsync<Loan[]>("/api/loans?active=true"),
            client.GetFromJsonAsync<Loan[]>("/api/loans?active=true"));
        foreach (var loans in results)
            Assert.Equal(seeded[1].Id, Assert.Single(loans!).Id);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        Assert.Equal(2, await db.Loans.CountAsync());
        Assert.Equal(1, await db.Loans.CountAsync(loan => loan.ReturnedAt == null));
    }
}
