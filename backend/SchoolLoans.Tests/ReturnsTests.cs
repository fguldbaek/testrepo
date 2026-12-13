using System.Net;
using System.Net.Http.Json;
using SchoolLoans.Api.Contracts;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class ReturnsTests
{
    private static async Task<Loan> CreateLoan(HttpClient client)
    {
        var bookResponse = await client.PostAsJsonAsync("/api/books", new { copyNumber = "B1", title = "Bogen", author = "Forfatter" });
        Assert.Equal(HttpStatusCode.Created, bookResponse.StatusCode);
        var book = (await bookResponse.Content.ReadFromJsonAsync<Book>())!;
        var borrowerResponse = await client.PostAsJsonAsync("/api/borrowers", new { studentNumber = "E1", name = "Eleven" });
        Assert.Equal(HttpStatusCode.Created, borrowerResponse.StatusCode);
        var borrower = (await borrowerResponse.Content.ReadFromJsonAsync<Borrower>())!;
        var response = await client.PostAsJsonAsync("/api/loans", new { bookId = book.Id, borrowerId = borrower.Id });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<Loan>())!;
    }

    [Fact]
    public async Task FlowReturnsOnceAndAllowsAnotherLoan()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var loan = await CreateLoan(client);
        var active = await client.GetFromJsonAsync<Loan[]>("/api/loans?active=true");
        Assert.Contains(active!, x => x.Id == loan.Id);
        var conflict = await client.PostAsJsonAsync("/api/loans", new { loan.BookId, loan.BorrowerId });
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
        var responses = await Task.WhenAll(Enumerable.Range(0, 3).Select(_ => client.PostAsync($"/api/loans/{loan.Id}/return", null)));
        foreach (var response in responses) Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var saved = await Task.WhenAll(responses.Select(x => x.Content.ReadFromJsonAsync<Loan>()));
        Assert.NotNull(saved[0]!.ReturnedAt);
        Assert.All(saved, x => Assert.Equal(saved[0]!.ReturnedAt, x!.ReturnedAt));
        Assert.Empty((await client.GetFromJsonAsync<Loan[]>("/api/loans?active=true"))!);
        var next = await client.PostAsJsonAsync("/api/loans", new { loan.BookId, loan.BorrowerId });
        Assert.Equal(HttpStatusCode.Created, next.StatusCode);
        var repeat = await client.PostAsync($"/api/loans/{loan.Id}/return", null);
        Assert.Equal(saved[0]!.ReturnedAt, (await repeat.Content.ReadFromJsonAsync<Loan>())!.ReturnedAt);
        Assert.Single((await client.GetFromJsonAsync<Loan[]>("/api/loans?active=true"))!);
    }

    [Fact]
    public async Task RejectsInvalidAndUnknownIdsWithoutChangingLoans()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        await CreateLoan(client);
        foreach (var id in new[] { "invalid", Guid.Empty.ToString() })
        {
            var response = await client.PostAsync($"/api/loans/{id}/return", null);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Equal("validation", (await response.Content.ReadFromJsonAsync<ApiError>())!.Code);
        }
        var missing = await client.PostAsync($"/api/loans/{Guid.NewGuid()}/return", null);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.Equal("not_found", (await missing.Content.ReadFromJsonAsync<ApiError>())!.Code);
        Assert.Single((await client.GetFromJsonAsync<Loan[]>("/api/loans?active=true"))!);
    }
}
