using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class CatalogTests
{
    private static async Task SeedAsync(TestAppFactory factory)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        db.Books.AddRange(
            new Book { Id = Guid.NewGuid(), CopyNumber = "EX-101", Title = "Øens historie", Author = "Anna Jensen" },
            new Book { Id = Guid.NewGuid(), CopyNumber = "EX-202", Title = "Matematik", Author = "Bo Hansen" });
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task ListsAllCopiesWithTheirCatalogFields()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        await SeedAsync(factory);

        using var response = await client.GetAsync("/api/books");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var books = await response.Content.ReadFromJsonAsync<BookDto[]>();
        Assert.NotNull(books);
        Assert.Equal(2, books.Length);
        var book = Assert.Single(books.Where(b => b.CopyNumber == "EX-101"));
        Assert.NotEqual(Guid.Empty, book.Id);
        Assert.Equal("Øens historie", book.Title);
        Assert.Equal("Anna Jensen", book.Author);
    }

    [Theory]
    [InlineData("  øENS  ", "EX-101")]
    [InlineData("jEnSeN", "EX-101")]
    [InlineData("ex-202", "EX-202")]
    public async Task SearchesEveryCatalogFieldIgnoringCaseAndOuterWhitespace(string query, string expectedCopy)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        await SeedAsync(factory);

        var books = await client.GetFromJsonAsync<BookDto[]>("/api/books?q=" + Uri.EscapeDataString(query));
        Assert.NotNull(books);
        Assert.Equal(expectedCopy, Assert.Single(books).CopyNumber);
    }

    [Fact]
    public async Task UnknownQueryReturnsSuccessfulEmptyArray()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        await SeedAsync(factory);

        using var response = await client.GetAsync("/api/books?q=ukendt");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var books = await response.Content.ReadFromJsonAsync<BookDto[]>();
        Assert.NotNull(books);
        Assert.Empty(books);
    }

    [Fact]
    public async Task WhitespaceQueryReturnsAllBooks()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        await SeedAsync(factory);

        var books = await client.GetFromJsonAsync<BookDto[]>("/api/books?q=%20%20");
        Assert.NotNull(books);
        Assert.Equal(2, books.Length);
    }

    [Fact]
    public async Task ParallelRequestsPreserveResultsAndFactoriesAreIsolated()
    {
        using var factory = new TestAppFactory();
        using var otherFactory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var otherClient = otherFactory.CreateClient();
        await SeedAsync(factory);

        var requests = Enumerable.Range(0, 12)
            .Select(_ => client.GetFromJsonAsync<BookDto[]>("/api/books?q=jensen"));
        var results = await Task.WhenAll(requests);
        foreach (var books in results)
        {
            Assert.NotNull(books);
            Assert.Equal("EX-101", Assert.Single(books).CopyNumber);
        }
        var otherBooks = await otherClient.GetFromJsonAsync<BookDto[]>("/api/books");
        Assert.NotNull(otherBooks);
        Assert.Empty(otherBooks);
    }
}
