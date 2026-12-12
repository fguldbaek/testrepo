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
        Assert.Equal("not_found", (await response.Content.ReadFromJsonAsync<ApiError>())!.Code);
    }

    [Fact]
    public async Task ConcurrentAndRepeatedReturnsPreserveFirstTimestamp()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var bookId = Guid.NewGuid();
        var borrowerId = Guid.NewGuid();
        var loanId = Guid.NewGuid();
        var borrowedAt = DateTimeOffset.UtcNow.AddDays(-1);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
            db.Books.Add(new Book { Id = bookId, CopyNumber = "RETURN-1", Title = "Bogen", Author = "Forfatter" });
            db.Borrowers.Add(new Borrower { Id = borrowerId, StudentNumber = "RETURN-E1", Name = "Elev" });
            db.Loans.Add(new Loan { Id = loanId, BookId = bookId, BorrowerId = borrowerId, BorrowedAt = borrowedAt });
            await db.SaveChangesAsync();
        }

        var before = DateTimeOffset.UtcNow;
        var responses = await Task.WhenAll(Enumerable.Range(0, 4)
            .Select(_ => client.PostAsync($"/api/loans/{loanId}/return", null)));
        var loans = new List<LoanDto>();
        foreach (var response in responses)
        {
            using (response)
            {
                Assert.Equal(HttpStatusCode.OK, response.StatusCode);
                loans.Add((await response.Content.ReadFromJsonAsync<LoanDto>())!);
            }
        }
        Assert.NotNull(loans[0].ReturnedAt);
        Assert.InRange(loans[0].ReturnedAt!.Value, before, DateTimeOffset.UtcNow);
        Assert.All(loans, loan =>
        {
            Assert.Equal(loans[0].ReturnedAt, loan.ReturnedAt);
            Assert.Equal(borrowedAt, loan.BorrowedAt);
            Assert.Equal(bookId, loan.BookId);
            Assert.Equal(borrowerId, loan.BorrowerId);
        });
        using var repeated = await client.PostAsync($"/api/loans/{loanId}/return", null);
        Assert.Equal(HttpStatusCode.OK, repeated.StatusCode);
        Assert.Equal(loans[0].ReturnedAt, (await repeated.Content.ReadFromJsonAsync<LoanDto>())!.ReturnedAt);
        using var finalScope = factory.Services.CreateScope();
        var stored = await finalScope.ServiceProvider.GetRequiredService<SchoolDbContext>().Loans.AsNoTracking().SingleAsync();
        Assert.Equal(loans[0].ReturnedAt, stored.ReturnedAt);
    }

    [Fact]
    public async Task RegistrationCheckoutReturnAndCheckoutAgainWorkTogether()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var bookResponse = await client.PostAsJsonAsync("/api/books", new CreateBookRequest("FLOW-1", "Flowbogen", "Forfatter"));
        Assert.Equal(HttpStatusCode.Created, bookResponse.StatusCode);
        var book = (await bookResponse.Content.ReadFromJsonAsync<BookDto>())!;
        using var borrowerResponse = await client.PostAsJsonAsync("/api/borrowers", new CreateBorrowerRequest("FLOW-E1", "Elev"));
        Assert.Equal(HttpStatusCode.Created, borrowerResponse.StatusCode);
        var borrower = (await borrowerResponse.Content.ReadFromJsonAsync<BorrowerDto>())!;
        var request = new CreateLoanRequest(book.Id, borrower.Id);
        using var checkout = await client.PostAsJsonAsync("/api/loans", request);
        Assert.Equal(HttpStatusCode.Created, checkout.StatusCode);
        var loan = (await checkout.Content.ReadFromJsonAsync<LoanDto>())!;
        var active = (await client.GetFromJsonAsync<LoanDto[]>("/api/loans?active=true"))!;
        Assert.Contains(active, item => item.Id == loan.Id && item.ReturnedAt == null);
        using var returned = await client.PostAsync($"/api/loans/{loan.Id}/return", null);
        Assert.Equal(HttpStatusCode.OK, returned.StatusCode);
        var returnedLoan = (await returned.Content.ReadFromJsonAsync<LoanDto>())!;
        Assert.NotNull(returnedLoan.ReturnedAt);
        Assert.DoesNotContain((await client.GetFromJsonAsync<LoanDto[]>("/api/loans?active=true"))!, item => item.Id == loan.Id);
        using var secondCheckout = await client.PostAsJsonAsync("/api/loans", request);
        Assert.Equal(HttpStatusCode.Created, secondCheckout.StatusCode);
        var secondLoan = (await secondCheckout.Content.ReadFromJsonAsync<LoanDto>())!;
        Assert.NotEqual(loan.Id, secondLoan.Id);
        Assert.Equal(book.Id, secondLoan.BookId);
        Assert.Null(secondLoan.ReturnedAt);
        using var repeat = await client.PostAsync($"/api/loans/{loan.Id}/return", null);
        Assert.Equal(returnedLoan.ReturnedAt, (await repeat.Content.ReadFromJsonAsync<LoanDto>())!.ReturnedAt);
        Assert.Contains((await client.GetFromJsonAsync<LoanDto[]>("/api/loans?active=true"))!, item => item.Id == secondLoan.Id);
    }
}
