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
    public async Task Active_query_returns_only_active_flat_loans_with_correct_references_and_time()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var activeId = Guid.NewGuid();
        var returnedId = Guid.NewGuid();
        var bookId = Guid.NewGuid();
        var borrowerId = Guid.NewGuid();
        var borrowedAt = new DateTimeOffset(2026, 1, 2, 10, 30, 0, TimeSpan.Zero);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
            db.Books.Add(new Book
            {
                Id = bookId, CopyNumber = "COPY-1", Title = "Skolens bog", Author = "Forfatter"
            });
            db.Borrowers.Add(new Borrower
            {
                Id = borrowerId, StudentNumber = "E-1", Name = "Anna Andersen"
            });
            // A returned and an active loan may reference the same physical copy.
            db.Loans.AddRange(
                new Loan
                {
                    Id = activeId, BookId = bookId, BorrowerId = borrowerId,
                    BorrowedAt = borrowedAt, ReturnedAt = null
                },
                new Loan
                {
                    Id = returnedId, BookId = bookId, BorrowerId = borrowerId,
                    BorrowedAt = borrowedAt.AddDays(-2), ReturnedAt = borrowedAt.AddDays(-1)
                });
            await db.SaveChangesAsync();
        }

        using var response = await client.GetAsync("/api/loans?active=true");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var loans = await response.Content.ReadFromJsonAsync<LoanDto[]>();
        var loan = Assert.Single(loans!);
        Assert.Equal(activeId, loan.Id);
        Assert.Equal(bookId, loan.BookId);
        Assert.Equal(borrowerId, loan.BorrowerId);
        Assert.Equal(borrowedAt, loan.BorrowedAt);
        Assert.Null(loan.ReturnedAt);

        var all = await client.GetFromJsonAsync<LoanDto[]>("/api/loans?active=false");
        Assert.Equal(2, all!.Length);
        Assert.Contains(all, item => item.Id == returnedId && item.ReturnedAt != null);
    }

    [Fact]
    public async Task No_loans_returns_empty_array()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var loans = await client.GetFromJsonAsync<LoanDto[]>("/api/loans?active=true");
        Assert.NotNull(loans);
        Assert.Empty(loans);
    }

    [Fact]
    public async Task Default_query_excludes_returned_loans()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
            var book = new Book
            {
                Id = Guid.NewGuid(), CopyNumber = "RETURNED", Title = "Afleveret", Author = "Forfatter"
            };
            var borrower = new Borrower
            {
                Id = Guid.NewGuid(), StudentNumber = "E-2", Name = "Bo"
            };
            db.Books.Add(book);
            db.Borrowers.Add(borrower);
            db.Loans.Add(new Loan
            {
                Id = Guid.NewGuid(), BookId = book.Id, BorrowerId = borrower.Id,
                BorrowedAt = DateTimeOffset.UtcNow.AddDays(-2),
                ReturnedAt = DateTimeOffset.UtcNow.AddDays(-1)
            });
            await db.SaveChangesAsync();
        }

        var loans = await client.GetFromJsonAsync<LoanDto[]>("/api/loans");
        Assert.Empty(loans!);
    }
}
