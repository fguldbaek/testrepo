using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using SchoolLoans.Api.Modules;

namespace SchoolLoans.Api.Modules.Catalog;

public sealed class CatalogModule : IModule
{
    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/books", async (string? q, SchoolDbContext db, CancellationToken cancellationToken) =>
        {
            var query = q?.Trim() ?? "";
            var books = await db.Books.AsNoTracking().ToListAsync(cancellationToken);
            var result = books
                .Where(book => query.Length == 0
                    || book.CopyNumber.Contains(query, StringComparison.OrdinalIgnoreCase)
                    || book.Title.Contains(query, StringComparison.OrdinalIgnoreCase)
                    || book.Author.Contains(query, StringComparison.OrdinalIgnoreCase))
                .OrderBy(book => book.CopyNumber, StringComparer.Ordinal)
                .ThenBy(book => book.Id)
                .Select(book => new Book(book.Id, book.CopyNumber, book.Title, book.Author))
                .ToArray();
            return Results.Ok(result);
        });
    }
}
