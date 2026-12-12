using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class BookRegistrationTests
{
    [Fact]
    public async Task CreatesAndPersistsTrimmedBook()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync("/api/books",
            new CreateBookRequest(" B-1 ", " Bogen ", " Forfatteren "));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var book = await response.Content.ReadFromJsonAsync<BookDto>();
        Assert.NotNull(book);
        Assert.NotEqual(Guid.Empty, book!.Id);
        Assert.Equal("B-1", book.CopyNumber);
        Assert.Equal("Bogen", book.Title);
        Assert.Equal("Forfatteren", book.Author);
        Assert.Equal($"/api/books/{book.Id}", response.Headers.Location?.OriginalString);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        var saved = await db.Books.SingleAsync();
        Assert.Equal(book.Id, saved.Id);
        Assert.Equal(book.CopyNumber, saved.CopyNumber);
        Assert.Equal(book.Title, saved.Title);
        Assert.Equal(book.Author, saved.Author);
    }

    [Theory]
    [InlineData("", "Titel", "Forfatter")]
    [InlineData("B-1", "   ", "Forfatter")]
    [InlineData("B-1", "Titel", "\t")]
    [InlineData(null, "Titel", "Forfatter")]
    [InlineData("B-1", null, "Forfatter")]
    [InlineData("B-1", "Titel", null)]
    public async Task RejectsMissingFieldsWithoutSaving(string? number, string? title, string? author)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync("/api/books",
            new { copyNumber = number, title, author });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var error = await response.Content.ReadFromJsonAsync<ApiError>();
        Assert.Equal("validation_error", error?.Code);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        Assert.Empty(await db.Books.ToListAsync());
    }

    [Theory]
    [InlineData("{")]
    [InlineData("{\"copyNumber\":123,\"title\":\"Titel\",\"author\":\"Forfatter\"}")]
    [InlineData("{\"copyNumber\":\"B-1\",\"title\":false,\"author\":\"Forfatter\"}")]
    [InlineData("{\"copyNumber\":\"B-1\",\"title\":\"Titel\",\"author\":[]}")]
    [InlineData("null")]
    [InlineData("")]
    [InlineData(null)]
    public async Task InvalidBodyReturnsJsonErrorWithoutSaving(string? body)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/books");
        if (body is not null)
        {
            request.Content = new StringContent(body, Encoding.UTF8, "application/json");
        }

        using var response = await client.SendAsync(request);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
        var error = await response.Content.ReadFromJsonAsync<ApiError>();
        Assert.NotNull(error);
        Assert.False(string.IsNullOrWhiteSpace(error!.Code));
        Assert.False(string.IsNullOrWhiteSpace(error.Message));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        Assert.Empty(await db.Books.ToListAsync());
    }

    [Fact]
    public async Task DuplicateNumberReturnsConflictWithoutExtraBook()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var first = await client.PostAsJsonAsync("/api/books",
            new CreateBookRequest("B-1", "Original", "Forfatter"));
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        using var duplicate = await client.PostAsJsonAsync("/api/books",
            new CreateBookRequest(" B-1 ", "Anden titel", "Anden forfatter"));
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        var error = await duplicate.Content.ReadFromJsonAsync<ApiError>();
        Assert.Equal("duplicate_copy_number", error?.Code);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        var saved = await db.Books.SingleAsync();
        Assert.Equal("Original", saved.Title);
    }

    [Fact]
    public async Task ConcurrentDuplicateRequestsSaveExactlyOneBook()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var request = new CreateBookRequest("B-1", "Titel", "Forfatter");
        var responses = await Task.WhenAll(
            client.PostAsJsonAsync("/api/books", request),
            client.PostAsJsonAsync("/api/books", request));
        try
        {
            Assert.Single(responses.Where(r => r.StatusCode == HttpStatusCode.Created));
            Assert.Single(responses.Where(r => r.StatusCode == HttpStatusCode.Conflict));
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
            Assert.Equal(1, await db.Books.CountAsync());
        }
        finally
        {
            foreach (var response in responses) response.Dispose();
        }
    }

    [Fact]
    public async Task CopyNumbersAreCaseSensitive()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        foreach (var number in new[] { "B-1", "b-1" })
        {
            using var response = await client.PostAsJsonAsync("/api/books",
                new CreateBookRequest(number, "Titel", "Forfatter"));
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        }
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        Assert.Equal(2, await db.Books.CountAsync());
    }
}
