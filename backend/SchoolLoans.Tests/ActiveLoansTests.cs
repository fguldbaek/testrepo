using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class ActiveLoansTests
{
    [Fact]
    public async Task ActiveLoansExcludeReturnedLoansAndPreserveContract()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var book = new Book
        {
            Id = Guid.NewGuid(), CopyNumber = "COPY-5", Title = "Skolens bog", Author = "Forfatter"
        };
        var borrower = new Borrower
        {
            Id = Guid.NewGuid(), StudentNumber = "STUDENT-5", Name = "Anna"
        };
        var borrowedAt = new DateTimeOffset(2026, 1, 15, 10, 30, 0, TimeSpan.Zero);
        var active = new Loan
        {
            Id = Guid.NewGuid(), BookId = book.Id, BorrowerId = borrower.Id,
            BorrowedAt = borrowedAt, ReturnedAt = null
        };
        var returned = new Loan
        {
            Id = Guid.NewGuid(), BookId = book.Id, BorrowerId = borrower.Id,
            BorrowedAt = borrowedAt.AddDays(-2), ReturnedAt = borrowedAt.AddDays(-1)
        };
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
            db.Books.Add(book);
            db.Borrowers.Add(borrower);
            db.Loans.AddRange(active, returned);
            await db.SaveChangesAsync();
        }

        using var response = await client.GetAsync("/api/loans?active=true");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var loans = await response.Content.ReadFromJsonAsync<LoanDto[]>();
        var loan = Assert.Single(Assert.IsType<LoanDto[]>(loans));
        Assert.Equal(active.Id, loan.Id);
        Assert.Equal(book.Id, loan.BookId);
        Assert.Equal(borrower.Id, loan.BorrowerId);
        Assert.Equal(borrowedAt, loan.BorrowedAt);
        Assert.Null(loan.ReturnedAt);
    }

    [Fact]
    public async Task EmptyDatabaseReturnsEmptyArray()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var response = await client.GetAsync("/api/loans?active=true");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var loans = await response.Content.ReadFromJsonAsync<LoanDto[]>();
        Assert.Empty(Assert.IsType<LoanDto[]>(loans));
    }
}
