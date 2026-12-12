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
    public async Task Existing_book_and_borrower_create_a_persisted_loan_with_server_time()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var (bookId, borrowerId) = await SeedAsync(factory);
        var before = DateTimeOffset.UtcNow;
        var response = await client.PostAsJsonAsync("/api/loans", new { bookId, borrowerId });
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
        var stored = await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Loans.SingleAsync();
        Assert.Equal(loan.Id, stored.Id);
        Assert.Equal(loan.BorrowedAt, stored.BorrowedAt);
        Assert.Null(stored.ReturnedAt);
    }

    [Theory]
    [InlineData("{\"bookId\":\"invalid\",\"borrowerId\":\"invalid\"}")]
    [InlineData("{\"bookId\":\"00000000-0000-0000-0000-000000000000\",\"borrowerId\":\"00000000-0000-0000-0000-000000000001\"}")]
    [InlineData("{\"bookId\":\"00000000-0000-0000-0000-000000000001\",\"borrowerId\":\"bad\"}")]
    [InlineData("{}")]
    [InlineData("null")]
    [InlineData("{broken")]
    public async Task Invalid_UUIDs_or_JSON_return_400(string json)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var response = await client.PostAsync("/api/loans", new StringContent(json, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("validation_error", (await response.Content.ReadFromJsonAsync<ApiError>())!.Code);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("text/plain")]
    public async Task Missing_or_non_JSON_content_type_returns_400_without_creating_a_loan(string? contentType)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var (bookId, borrowerId) = await SeedAsync(factory);
        var json = System.Text.Json.JsonSerializer.Serialize(new { bookId, borrowerId });
        using var content = new StringContent(json, Encoding.UTF8);
        content.Headers.ContentType = contentType is null
            ? null
            : new System.Net.Http.Headers.MediaTypeHeaderValue(contentType);
        Assert.Equal(contentType, content.Headers.ContentType?.MediaType);

        using var response = await client.PostAsync("/api/loans", content);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
        var error = await response.Content.ReadFromJsonAsync<ApiError>();
        Assert.NotNull(error);
        Assert.Equal("validation_error", error!.Code);
        Assert.False(string.IsNullOrWhiteSpace(error.Message));
        using var scope = factory.Services.CreateScope();
        Assert.Empty(await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Loans.ToListAsync());
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Unknown_reference_returns_404_without_creating_a_loan(bool unknownBook)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var (bookId, borrowerId) = await SeedAsync(factory);
        var response = await client.PostAsJsonAsync("/api/loans", new
        {
            bookId = unknownBook ? Guid.NewGuid() : bookId,
            borrowerId = unknownBook ? borrowerId : Guid.NewGuid()
        });
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("not_found", (await response.Content.ReadFromJsonAsync<ApiError>())!.Code);
        using var scope = factory.Services.CreateScope();
        Assert.Empty(await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Loans.ToListAsync());
    }

    [Fact]
    public async Task Concurrent_requests_share_database_but_not_connections_and_only_one_succeeds()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var (bookId, borrowerId) = await SeedAsync(factory);
        using (var firstScope = factory.Services.CreateScope())
        using (var secondScope = factory.Services.CreateScope())
        {
            var first = firstScope.ServiceProvider.GetRequiredService<SchoolDbContext>();
            var second = secondScope.ServiceProvider.GetRequiredService<SchoolDbContext>();
            Assert.NotSame(first, second);
            Assert.NotSame(first.Database.GetDbConnection(), second.Database.GetDbConnection());
            Assert.Equal(first.Database.GetDbConnection().ConnectionString, second.Database.GetDbConnection().ConnectionString);
        }
        var start = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        async Task<HttpResponseMessage> SendAsync()
        {
            await start.Task;
            return await client.PostAsJsonAsync("/api/loans", new { bookId, borrowerId });
        }
        var firstRequest = SendAsync();
        var secondRequest = SendAsync();
        start.SetResult(true);
        var responses = await Task.WhenAll(firstRequest, secondRequest);
        Assert.Single(responses.Where(response => response.StatusCode == HttpStatusCode.Created));
        var conflict = Assert.Single(responses.Where(response => response.StatusCode == HttpStatusCode.Conflict));
        Assert.Equal("conflict", (await conflict.Content.ReadFromJsonAsync<ApiError>())!.Code);
        using var scope = factory.Services.CreateScope();
        var loans = await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Loans.ToListAsync();
        var loan = Assert.Single(loans);
        Assert.Equal(bookId, loan.BookId);
        Assert.Null(loan.ReturnedAt);
    }

    [Fact]
    public async Task Returned_history_does_not_prevent_a_new_loan()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var (bookId, borrowerId) = await SeedAsync(factory);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
            db.Loans.Add(new Loan
            {
                Id = Guid.NewGuid(), BookId = bookId, BorrowerId = borrowerId,
                BorrowedAt = DateTimeOffset.UtcNow.AddDays(-2), ReturnedAt = DateTimeOffset.UtcNow.AddDays(-1)
            });
            await db.SaveChangesAsync();
        }
        var response = await client.PostAsJsonAsync("/api/loans", new { bookId, borrowerId });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        using var checkScope = factory.Services.CreateScope();
        var loans = await checkScope.ServiceProvider.GetRequiredService<SchoolDbContext>().Loans.ToListAsync();
        Assert.Equal(2, loans.Count);
        Assert.Single(loans.Where(loan => loan.ReturnedAt == null));
    }

    private static async Task<(Guid BookId, Guid BorrowerId)> SeedAsync(TestAppFactory factory)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        var book = new Book { Id = Guid.NewGuid(), CopyNumber = "COPY-1", Title = "Skolebogen", Author = "Forfatter" };
        var borrower = new Borrower { Id = Guid.NewGuid(), StudentNumber = "STUDENT-1", Name = "Anna" };
        db.Books.Add(book);
        db.Borrowers.Add(borrower);
        await db.SaveChangesAsync();
        return (book.Id, borrower.Id);
    }
}
