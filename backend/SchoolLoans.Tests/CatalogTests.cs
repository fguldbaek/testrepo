using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class CatalogTests
{
    [Fact]
    public async Task ListsAllCopiesWithTheirCatalogFieldsInStableOrder()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var seeded = await SeedAsync(factory);

        var response = await client.GetAsync("/api/books");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var books = await response.Content.ReadFromJsonAsync<BookDto[]>();
        Assert.NotNull(books);
        Assert.Equal(new[] { "A-01", "A-02", "B-03" }, books.Select(book => book.CopyNumber));
        var first = books[0];
        Assert.Equal(seeded[1].Id, first.Id);
        Assert.Equal("Astronomi", first.Title);
        Assert.Equal("Sofie Jensen", first.Author);
        Assert.Equal(2, books.Count(book => book.Title == "Astronomi"));
    }

    [Theory]
    [InlineData("ASTRONOMI", 2)]
    [InlineData("  sofie JENSEN  ", 2)]
    [InlineData("a-02", 1)]
    [InlineData("ØRN", 1)]
    [InlineData("   ", 3)]
    public async Task SearchesEveryCatalogFieldIgnoringCaseAndOuterWhitespace(string query, int count)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        await SeedAsync(factory);

        var response = await client.GetAsync("/api/books?q=" + Uri.EscapeDataString(query));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var books = await response.Content.ReadFromJsonAsync<BookDto[]>();
        Assert.NotNull(books);
        Assert.Equal(count, books.Length);
    }

    [Fact]
    public async Task UnmatchedSearchReturnsAnEmptyJsonArray()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        await SeedAsync(factory);

        var response = await client.GetAsync("/api/books?q=findes-ikke");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var books = await response.Content.ReadFromJsonAsync<BookDto[]>();
        Assert.NotNull(books);
        Assert.Empty(books);
    }

    [Fact]
    public async Task EmptyCatalogReturnsAnEmptyArray()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();

        var books = await client.GetFromJsonAsync<BookDto[]>("/api/books");

        Assert.NotNull(books);
        Assert.Empty(books);
    }

    [Fact]
    public async Task ConcurrentSearchesUseIndependentDatabaseContexts()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        await SeedAsync(factory);

        var results = await Task.WhenAll(
            client.GetFromJsonAsync<BookDto[]>("/api/books?q=A-01"),
            client.GetFromJsonAsync<BookDto[]>("/api/books?q=B-03"));

        Assert.Equal("A-01", Assert.Single(results[0]!).CopyNumber);
        Assert.Equal("B-03", Assert.Single(results[1]!).CopyNumber);
    }

    private static async Task<Book[]> SeedAsync(TestAppFactory factory)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        var books = new[]
        {
            new Book { Id = Guid.NewGuid(), CopyNumber = "B-03", Title = "Ørnens verden", Author = "Bo Lund" },
            new Book { Id = Guid.NewGuid(), CopyNumber = "A-01", Title = "Astronomi", Author = "Sofie Jensen" },
            new Book { Id = Guid.NewGuid(), CopyNumber = "A-02", Title = "Astronomi", Author = "Sofie Jensen" }
        };
        db.Books.AddRange(books);
        await db.SaveChangesAsync();
        return books;
    }
}
