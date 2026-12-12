using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class BookRegistrationTests
{
    [Fact]
    public async Task ValidBookIsTrimmedReturnedAndPersisted()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/books",
            new CreateBookRequest(" B-01 ", " Bogen ", " Forfatteren "));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var book = (await response.Content.ReadFromJsonAsync<BookDto>())!;
        Assert.NotEqual(Guid.Empty, book.Id);
        Assert.Equal("B-01", book.CopyNumber);
        Assert.Equal("Bogen", book.Title);
        Assert.Equal("Forfatteren", book.Author);
        Assert.Equal($"/api/books/{book.Id}", response.Headers.Location?.OriginalString);
        using var scope = factory.Services.CreateScope();
        var stored = await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Books.SingleAsync();
        Assert.Equal(book.Id, stored.Id);
        Assert.Equal(book.CopyNumber, stored.CopyNumber);
        Assert.Equal(book.Title, stored.Title);
        Assert.Equal(book.Author, stored.Author);
    }

    [Theory]
    [InlineData("", "Titel", "Forfatter")]
    [InlineData("   ", "Titel", "Forfatter")]
    [InlineData("B1", "", "Forfatter")]
    [InlineData("B1", "Titel", " \t ")]
    [InlineData(null, "Titel", "Forfatter")]
    [InlineData("B1", null, "Forfatter")]
    [InlineData("B1", "Titel", null)]
    public async Task EmptyFieldsReturnValidationErrorWithoutSaving(
        string? copyNumber, string? title, string? author)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/books", new { copyNumber, title, author });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("validation_error", (await response.Content.ReadFromJsonAsync<ApiError>())?.Code);
        using var scope = factory.Services.CreateScope();
        Assert.Equal(0, await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Books.CountAsync());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("null")]
    [InlineData("{")]
    [InlineData("{\"copyNumber\":\"B2\",\"title\":\"Titel\",\"author\":\"Forfatter\"} trailing")]
    [InlineData("{\"copyNumber\":42,\"title\":\"Titel\",\"author\":\"Forfatter\"}")]
    [InlineData("{\"copyNumber\":\"B2\",\"title\":true,\"author\":\"Forfatter\"}")]
    [InlineData("{\"copyNumber\":\"B2\",\"title\":\"Titel\",\"author\":{}}")]
    [InlineData("[]")]
    [InlineData("42")]
    [InlineData("{}")] 
    public async Task InvalidBodiesReturnApiErrorWithoutChangingBooks(string? body)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var seeded = await client.PostAsJsonAsync("/api/books",
            new CreateBookRequest("Existing", "Eksisterende titel", "Eksisterende forfatter"));
        Assert.Equal(HttpStatusCode.Created, seeded.StatusCode);
        var existing = (await seeded.Content.ReadFromJsonAsync<BookDto>())!;

        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/books");
        if (body is not null)
            request.Content = new StringContent(body, Encoding.UTF8, "application/json");
        using var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(JsonValueKind.Object, json.RootElement.ValueKind);
        Assert.Equal("validation_error", json.RootElement.GetProperty("code").GetString());
        var message = json.RootElement.GetProperty("message");
        Assert.Equal(JsonValueKind.String, message.ValueKind);
        Assert.False(string.IsNullOrWhiteSpace(message.GetString()));

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        Assert.Equal(1, await db.Books.CountAsync());
        var stored = await db.Books.SingleAsync();
        Assert.Equal(existing.Id, stored.Id);
        Assert.Equal(existing.CopyNumber, stored.CopyNumber);
        Assert.Equal(existing.Title, stored.Title);
        Assert.Equal(existing.Author, stored.Author);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("text/plain")]
    [InlineData("application/x-www-form-urlencoded")]
    public async Task MissingOrWrongContentTypeRejectsValidJsonWithoutChangingBooks(string? contentType)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var seeded = await client.PostAsJsonAsync("/api/books",
            new CreateBookRequest("Existing", "Eksisterende titel", "Eksisterende forfatter"));
        Assert.Equal(HttpStatusCode.Created, seeded.StatusCode);
        var existing = (await seeded.Content.ReadFromJsonAsync<BookDto>())!;
        using var content = new StringContent(
            "{\"copyNumber\":\"New\",\"title\":\"Titel\",\"author\":\"Forfatter\"}", Encoding.UTF8);
        content.Headers.ContentType = contentType is null ? null
            : new System.Net.Http.Headers.MediaTypeHeaderValue(contentType);
        Assert.Equal(contentType, content.Headers.ContentType?.MediaType);

        using var response = await client.PostAsync("/api/books", content);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
        var error = await response.Content.ReadFromJsonAsync<ApiError>();
        Assert.NotNull(error);
        Assert.Equal("validation_error", error.Code);
        Assert.False(string.IsNullOrWhiteSpace(error.Message));
        using var scope = factory.Services.CreateScope();
        var stored = await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Books.SingleAsync();
        Assert.Equal(existing.Id, stored.Id);
        Assert.Equal(existing.CopyNumber, stored.CopyNumber);
        Assert.Equal(existing.Title, stored.Title);
        Assert.Equal(existing.Author, stored.Author);
    }

    [Fact]
    public async Task DuplicateAfterTrimmingReturnsConflictWithoutExtraBook()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var first = await client.PostAsJsonAsync("/api/books", new CreateBookRequest("B1", "Titel", "Forfatter"));
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        var duplicate = await client.PostAsJsonAsync("/api/books", new CreateBookRequest(" B1 ", "Anden", "Anden"));
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        Assert.Equal("conflict", (await duplicate.Content.ReadFromJsonAsync<ApiError>())?.Code);
        using var scope = factory.Services.CreateScope();
        var book = await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Books.SingleAsync();
        Assert.Equal("Titel", book.Title);
    }

    [Fact]
    public async Task ConcurrentDuplicateRegistrationsSaveExactlyOneBook()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var request = new CreateBookRequest("B1", "Titel", "Forfatter");
        var responses = await Task.WhenAll(
            client.PostAsJsonAsync("/api/books", request),
            client.PostAsJsonAsync("/api/books", request));
        Assert.Single(responses, response => response.StatusCode == HttpStatusCode.Created);
        Assert.Single(responses, response => response.StatusCode == HttpStatusCode.Conflict);
        using var scope = factory.Services.CreateScope();
        Assert.Equal(1, await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Books.CountAsync());
    }

    [Fact]
    public async Task CopyNumbersAreCaseSensitive()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        foreach (var number in new[] { "B1", "b1" })
        {
            var response = await client.PostAsJsonAsync("/api/books", new CreateBookRequest(number, "Titel", "Forfatter"));
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        }
        using var scope = factory.Services.CreateScope();
        Assert.Equal(2, await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Books.CountAsync());
    }
}
