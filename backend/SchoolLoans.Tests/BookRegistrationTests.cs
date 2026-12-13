using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class BookRegistrationTests
{
    private static CreateBookRequest Valid(string number = "B-1") => new(number, "Havet", "Anna");

    private static async Task AssertCount(TestAppFactory factory, int expected)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        Assert.Equal(expected, await db.Books.CountAsync());
    }

    [Fact]
    public async Task CreatesTrimmedBookAndPersistsIt()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync("/api/books", new CreateBookRequest(" B-1 ", " Havet ", " Anna "));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var book = (await response.Content.ReadFromJsonAsync<Book>())!;
        Assert.NotEqual(Guid.Empty, book.Id);
        using var scope = factory.Services.CreateScope();
        var stored = await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Books.SingleAsync();
        Assert.Equal(new Book(stored.Id, stored.CopyNumber, stored.Title, stored.Author), book);
        Assert.Equal("B-1", book.CopyNumber);
        Assert.Equal("Havet", book.Title);
        Assert.Equal("Anna", book.Author);
    }

    [Fact]
    public async Task RejectsMissingFieldsWithoutSaving()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        CreateBookRequest[] invalid = [new(null, "Havet", "Anna"), new("B-1", " ", "Anna"), new("B-1", "Havet", "")];
        foreach (var request in invalid)
        {
            using var response = await client.PostAsJsonAsync("/api/books", request);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Equal("validation", (await response.Content.ReadFromJsonAsync<ApiError>())!.Code);
        }
        await AssertCount(factory, 0);
    }

    [Fact]
    public async Task DuplicateIsRejectedAndCorrectedRetryWorks()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var first = await client.PostAsJsonAsync("/api/books", Valid());
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        using var duplicate = await client.PostAsJsonAsync("/api/books", Valid(" B-1 "));
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        Assert.Equal("duplicate_copy_number", (await duplicate.Content.ReadFromJsonAsync<ApiError>())!.Code);
        await AssertCount(factory, 1);
        using var corrected = await client.PostAsJsonAsync("/api/books", Valid("B-2"));
        Assert.Equal(HttpStatusCode.Created, corrected.StatusCode);
        await AssertCount(factory, 2);
    }

    [Fact]
    public async Task ConcurrentRepeatedRequestsCreateOneBook()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var responses = await Task.WhenAll(
            client.PostAsJsonAsync("/api/books", Valid()),
            client.PostAsJsonAsync("/api/books", Valid()));
        try
        {
            Assert.Single(responses, response => response.StatusCode == HttpStatusCode.Created);
            Assert.Single(responses, response => response.StatusCode == HttpStatusCode.Conflict);
            await AssertCount(factory, 1);
        }
        finally { foreach (var response in responses) response.Dispose(); }
    }
}
