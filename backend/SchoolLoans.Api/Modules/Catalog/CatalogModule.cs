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
        endpoints.MapGet("/api/books", async (
            string? q,
            SchoolDbContext db,
            CancellationToken cancellationToken) =>
        {
            var query = q?.Trim() ?? string.Empty;
            var books = await db.Books.AsNoTracking()
                .Select(book => new BookDto(book.Id, book.CopyNumber, book.Title, book.Author))
                .ToListAsync(cancellationToken);

            // SQLite's built-in case folding does not cover all Danish letters.
            // Apply one consistent Unicode-aware comparison to all search fields.
            var matches = books.Where(book => query.Length == 0
                || book.CopyNumber.Contains(query, StringComparison.OrdinalIgnoreCase)
                || book.Title.Contains(query, StringComparison.OrdinalIgnoreCase)
                || book.Author.Contains(query, StringComparison.OrdinalIgnoreCase));

            return Results.Ok(matches
                .OrderBy(book => book.Title, StringComparer.OrdinalIgnoreCase)
                .ThenBy(book => book.CopyNumber, StringComparer.Ordinal)
                .ThenBy(book => book.Id)
                .ToArray());
        });
    }
}
