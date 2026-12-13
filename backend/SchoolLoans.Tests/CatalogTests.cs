using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class CatalogTests
{
    private static async Task Seed(TestAppFactory factory)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        db.Books.AddRange(
            new BookEntity { Id = Guid.NewGuid(), CopyNumber = "EX-101", Title = "Øens historie", Author = "Anne Jensen" },
            new BookEntity { Id = Guid.NewGuid(), CopyNumber = "EX-202", Title = "Tal og mønstre", Author = "Bo Hansen" });
        await db.SaveChangesAsync();
    }

    private static async Task<Book[]> Read(HttpClient client, string path)
    {
        using var response = await client.GetAsync(path);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return Assert.IsType<Book[]>(await response.Content.ReadFromJsonAsync<Book[]>());
    }

    [Fact]
    public async Task Empty_database_returns_empty_catalog()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        Assert.Empty(await Read(client, "/api/books"));
    }

    [Fact]
    public async Task Catalog_returns_copy_number_title_and_author()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        await Seed(factory);
        var books = await Read(client, "/api/books");
        Assert.Equal(2, books.Length);
        var book = Assert.Single(books.Where(book => book.CopyNumber == "EX-101"));
        Assert.NotEqual(Guid.Empty, book.Id);
        Assert.Equal("Øens historie", book.Title);
        Assert.Equal("Anne Jensen", book.Author);
    }

    private static async Task AssertSearch(string query, string expectedCopyNumber)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        await Seed(factory);
        var books = await Read(client, "/api/books?q=" + Uri.EscapeDataString(query));
        Assert.Equal(expectedCopyNumber, Assert.Single(books).CopyNumber);
    }

    [Fact]
    public Task Searches_title_ignoring_case_and_surrounding_spaces() => AssertSearch("  ØENS  ", "EX-101");

    [Fact]
    public Task Searches_author_ignoring_case() => AssertSearch("hAnSeN", "EX-202");

    [Fact]
    public Task Searches_copy_number_ignoring_case() => AssertSearch("ex-101", "EX-101");

    [Fact]
    public async Task Missing_match_returns_empty_array_and_blank_query_returns_all()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        await Seed(factory);
        Assert.Empty(await Read(client, "/api/books?q=findes-ikke"));
        Assert.Equal(2, (await Read(client, "/api/books?q=%20%20")).Length);
    }

    [Fact]
    public async Task Concurrent_repeated_reads_are_stable_and_factories_are_isolated()
    {
        using var populated = new TestAppFactory();
        using var empty = new TestAppFactory();
        using var populatedClient = populated.CreateClient();
        using var emptyClient = empty.CreateClient();
        await Seed(populated);
        var requests = Enumerable.Range(0, 6)
            .Select(_ => Read(populatedClient, "/api/books?q=EX-101"));
        var results = await Task.WhenAll(requests);
        foreach (var books in results)
            Assert.Equal("EX-101", Assert.Single(books).CopyNumber);
        Assert.Empty(await Read(emptyClient, "/api/books"));
    }
}
