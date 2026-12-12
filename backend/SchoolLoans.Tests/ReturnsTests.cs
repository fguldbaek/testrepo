using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class ReturnsTests
{
    [Fact]
    public async Task UnknownLoanReturnsNotFound()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var response = await client.PostAsync($"/api/loans/{Guid.NewGuid()}/return", null);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var error = await response.Content.ReadFromJsonAsync<ApiError>();
        Assert.NotNull(error);
        Assert.False(string.IsNullOrWhiteSpace(error.Code));
        Assert.False(string.IsNullOrWhiteSpace(error.Message));
    }

    [Fact]
    public async Task ConcurrentReturnsPreserveOneTimestampAndReleaseBook()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var book = new Book { Id = Guid.NewGuid(), CopyNumber = "RETURN-1", Title = "Bogen", Author = "Forfatter" };
        var borrower = new Borrower { Id = Guid.NewGuid(), StudentNumber = "RETURN-1", Name = "Elev" };
        var loan = new Loan { Id = Guid.NewGuid(), BookId = book.Id, BorrowerId = borrower.Id, BorrowedAt = DateTimeOffset.UtcNow };
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
            db.Books.Add(book);
            db.Borrowers.Add(borrower);
            db.Loans.Add(loan);
            await db.SaveChangesAsync();
        }

        var before = DateTimeOffset.UtcNow;
        var responses = await Task.WhenAll(
            client.PostAsync($"/api/loans/{loan.Id}/return", null),
            client.PostAsync($"/api/loans/{loan.Id}/return", null));
        try
        {
            foreach (var response in responses) Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var first = (await responses[0].Content.ReadFromJsonAsync<LoanDto>())!;
            var second = (await responses[1].Content.ReadFromJsonAsync<LoanDto>())!;
            Assert.NotNull(first.ReturnedAt);
            Assert.Equal(first.ReturnedAt, second.ReturnedAt);
            Assert.InRange(first.ReturnedAt!.Value, before, DateTimeOffset.UtcNow);
            Assert.Equal(TimeSpan.Zero, first.ReturnedAt.Value.Offset);
            Assert.Equal(loan.BorrowedAt, first.BorrowedAt);
            Assert.Equal(book.Id, first.BookId);
            Assert.Equal(borrower.Id, first.BorrowerId);

            using var repeat = await client.PostAsync($"/api/loans/{loan.Id}/return", null);
            Assert.Equal(HttpStatusCode.OK, repeat.StatusCode);
            Assert.Equal(first.ReturnedAt, (await repeat.Content.ReadFromJsonAsync<LoanDto>())!.ReturnedAt);
            await using var scope = factory.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
            Assert.Equal(first.ReturnedAt, (await db.Loans.SingleAsync(x => x.Id == loan.Id)).ReturnedAt);
            db.Loans.Add(new Loan { Id = Guid.NewGuid(), BookId = book.Id, BorrowerId = borrower.Id, BorrowedAt = DateTimeOffset.UtcNow });
            await db.SaveChangesAsync();
        }
        finally
        {
            foreach (var response in responses) response.Dispose();
        }
    }

    [Fact]
    public async Task RegisterBorrowReturnAndBorrowSameBookAgain()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var bookResponse = await client.PostAsJsonAsync("/api/books", new CreateBookRequest("FLOW-1", "Flowbog", "Forfatter"));
        Assert.Equal(HttpStatusCode.Created, bookResponse.StatusCode);
        var book = (await bookResponse.Content.ReadFromJsonAsync<BookDto>())!;
        using var borrowerResponse = await client.PostAsJsonAsync("/api/borrowers", new CreateBorrowerRequest("FLOW-1", "Flowelev"));
        Assert.Equal(HttpStatusCode.Created, borrowerResponse.StatusCode);
        var borrower = (await borrowerResponse.Content.ReadFromJsonAsync<BorrowerDto>())!;
        var request = new CreateLoanRequest(book.Id, borrower.Id);
        using var loanResponse = await client.PostAsJsonAsync("/api/loans", request);
        Assert.Equal(HttpStatusCode.Created, loanResponse.StatusCode);
        var loan = (await loanResponse.Content.ReadFromJsonAsync<LoanDto>())!;
        Assert.Contains((await client.GetFromJsonAsync<LoanDto[]>("/api/loans?active=true"))!, item => item.Id == loan.Id);
        using var returned = await client.PostAsync($"/api/loans/{loan.Id}/return", null);
        Assert.Equal(HttpStatusCode.OK, returned.StatusCode);
        Assert.NotNull((await returned.Content.ReadFromJsonAsync<LoanDto>())!.ReturnedAt);
        Assert.DoesNotContain((await client.GetFromJsonAsync<LoanDto[]>("/api/loans?active=true"))!, item => item.Id == loan.Id);
        using var next = await client.PostAsJsonAsync("/api/loans", request);
        Assert.Equal(HttpStatusCode.Created, next.StatusCode);
        var nextLoan = (await next.Content.ReadFromJsonAsync<LoanDto>())!;
        Assert.NotEqual(loan.Id, nextLoan.Id);
        Assert.Equal(book.Id, nextLoan.BookId);
        Assert.Null(nextLoan.ReturnedAt);
    }
}
