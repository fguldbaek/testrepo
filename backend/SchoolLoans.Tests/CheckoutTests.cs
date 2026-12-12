using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class CheckoutTests
{
    [Fact]
    public async Task Existing_book_and_borrower_create_a_persisted_loan()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var (bookId, borrowerId) = await SeedAsync(factory);
        var before = DateTimeOffset.UtcNow;

        using var response = await client.PostAsJsonAsync("/api/loans", new CreateLoanRequest(bookId, borrowerId));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var loan = (await response.Content.ReadFromJsonAsync<LoanDto>())!;
        Assert.NotEqual(Guid.Empty, loan.Id);
        Assert.Equal(bookId, loan.BookId);
        Assert.Equal(borrowerId, loan.BorrowerId);
        Assert.Null(loan.ReturnedAt);
        Assert.Equal(TimeSpan.Zero, loan.BorrowedAt.Offset);
        Assert.InRange(loan.BorrowedAt, before, DateTimeOffset.UtcNow);
        Assert.Equal($"/api/loans/{loan.Id}", response.Headers.Location?.OriginalString);

        using var scope = factory.Services.CreateScope();
        var persisted = await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Loans.SingleAsync();
        Assert.Equal(loan.Id, persisted.Id);
        Assert.Equal(loan.BorrowedAt, persisted.BorrowedAt);
        Assert.Null(persisted.ReturnedAt);
    }

    [Theory]
    [InlineData("invalid", "11111111-1111-1111-1111-111111111111")]
    [InlineData("11111111-1111-1111-1111-111111111111", "invalid")]
    [InlineData("00000000-0000-0000-0000-000000000000", "11111111-1111-1111-1111-111111111111")]
    [InlineData("11111111-1111-1111-1111-111111111111", "00000000-0000-0000-0000-000000000000")]
    [InlineData(null, null)]
    public async Task Invalid_identifiers_return_400(string? bookId, string? borrowerId)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync("/api/loans", new { bookId, borrowerId });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("invalid_loan", (await response.Content.ReadFromJsonAsync<ApiError>())!.Code);
        await AssertNoLoansAsync(factory);
    }

    [Theory]
    [InlineData("{\"bookId\":")]
    [InlineData("")]
    public async Task Malformed_json_and_empty_body_return_api_error_without_saving(string body)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var content = new StringContent(body, Encoding.UTF8, "application/json");

        using var response = await client.PostAsync("/api/loans", content);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
        var error = await response.Content.ReadFromJsonAsync<ApiError>();
        Assert.NotNull(error);
        Assert.Equal("invalid_loan", error!.Code);
        Assert.False(string.IsNullOrWhiteSpace(error.Message));
        Assert.Equal("Request-body skal indeholde gyldig JSON med bookId og borrowerId.", error.Message);
        await AssertNoLoansAsync(factory);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Unknown_reference_returns_404(bool unknownBook)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var (bookId, borrowerId) = await SeedAsync(factory);
        using var response = await client.PostAsJsonAsync("/api/loans", new CreateLoanRequest(
            unknownBook ? Guid.NewGuid() : bookId,
            unknownBook ? borrowerId : Guid.NewGuid()));
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(unknownBook ? "book_not_found" : "borrower_not_found",
            (await response.Content.ReadFromJsonAsync<ApiError>())!.Code);
        await AssertNoLoansAsync(factory);
    }

    [Fact]
    public async Task Concurrent_requests_create_exactly_one_active_loan()
    {
        using var factory = new TestAppFactory();
        using var firstClient = factory.CreateClient();
        using var secondClient = factory.CreateClient();
        var (bookId, borrowerId) = await SeedAsync(factory);

        // The shared factory identifies one isolated database, not one shared connection.
        using (var firstScope = factory.Services.CreateScope())
        using (var secondScope = factory.Services.CreateScope())
        {
            var first = firstScope.ServiceProvider.GetRequiredService<SchoolDbContext>();
            var second = secondScope.ServiceProvider.GetRequiredService<SchoolDbContext>();
            Assert.NotSame(first, second);
            Assert.NotSame(first.Database.GetDbConnection(), second.Database.GetDbConnection());
            Assert.Equal(first.Database.GetConnectionString(), second.Database.GetConnectionString());
        }

        var gate = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        async Task<HttpResponseMessage> SubmitAsync(HttpClient client)
        {
            await gate.Task;
            return await client.PostAsJsonAsync("/api/loans", new CreateLoanRequest(bookId, borrowerId));
        }

        var firstRequest = SubmitAsync(firstClient);
        var secondRequest = SubmitAsync(secondClient);
        gate.SetResult(true);
        var responses = await Task.WhenAll(firstRequest, secondRequest);
        try
        {
            Assert.Single(responses.Where(response => response.StatusCode == HttpStatusCode.Created));
            var conflict = Assert.Single(responses.Where(response => response.StatusCode == HttpStatusCode.Conflict));
            Assert.Equal("book_already_on_loan", (await conflict.Content.ReadFromJsonAsync<ApiError>())!.Code);
            using var scope = factory.Services.CreateScope();
            var loans = await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Loans.ToListAsync();
            var loan = Assert.Single(loans);
            Assert.Equal(bookId, loan.BookId);
            Assert.Null(loan.ReturnedAt);
        }
        finally
        {
            foreach (var response in responses) response.Dispose();
        }
    }

    private static async Task<(Guid BookId, Guid BorrowerId)> SeedAsync(TestAppFactory factory)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        var book = new Book { Id = Guid.NewGuid(), CopyNumber = "COPY-1", Title = "Skolebogen", Author = "Forfatter" };
        var borrower = new Borrower { Id = Guid.NewGuid(), StudentNumber = "E-1", Name = "Anna" };
        db.Books.Add(book);
        db.Borrowers.Add(borrower);
        await db.SaveChangesAsync();
        return (book.Id, borrower.Id);
    }

    private static async Task AssertNoLoansAsync(TestAppFactory factory)
    {
        using var scope = factory.Services.CreateScope();
        Assert.Empty(await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Loans.ToListAsync());
    }
}
