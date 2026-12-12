using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using SchoolLoans.Api.Modules;

namespace SchoolLoans.Api.Modules.Catalog;

public sealed class CatalogModule : IModule
{
    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/books", GetBooks);
    }

    private static async Task<IResult> GetBooks(
        SchoolDbContext db, CancellationToken cancellationToken, string? q = null)
    {
        var query = q?.Trim() ?? string.Empty;
        // OrdinalIgnoreCase also handles characters beyond SQLite's ASCII-only NOCASE.
        var books = await db.Books.AsNoTracking().ToListAsync(cancellationToken);
        var results = books
            .Where(book => query.Length == 0
                || book.CopyNumber.Contains(query, StringComparison.OrdinalIgnoreCase)
                || book.Title.Contains(query, StringComparison.OrdinalIgnoreCase)
                || book.Author.Contains(query, StringComparison.OrdinalIgnoreCase))
            .OrderBy(book => book.Title, StringComparer.OrdinalIgnoreCase)
            .ThenBy(book => book.CopyNumber, StringComparer.Ordinal)
            .ThenBy(book => book.Id)
            .Select(book => new BookDto(book.Id, book.CopyNumber, book.Title, book.Author))
            .ToArray();
        return Results.Ok(results);
    }
}
