using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using SchoolLoans.Api.Modules;

namespace SchoolLoans.Api.Modules.BookRegistration;

public sealed class BookRegistrationModule : IModule
{
    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/books", Register);
    }

    private static async Task<IResult> Register(
        CreateBookRequest request, SchoolDbContext db, CancellationToken cancellationToken)
    {
        var copyNumber = request.CopyNumber?.Trim();
        var title = request.Title?.Trim();
        var author = request.Author?.Trim();
        if (string.IsNullOrWhiteSpace(copyNumber) ||
            string.IsNullOrWhiteSpace(title) || string.IsNullOrWhiteSpace(author))
        {
            return Results.BadRequest(new ApiError("validation_error",
                "Eksemplarnummer, titel og forfatter skal udfyldes."));
        }

        if (await db.Books.AnyAsync(b => b.CopyNumber == copyNumber, cancellationToken))
            return Duplicate();

        var book = new Book
        {
            Id = Guid.NewGuid(), CopyNumber = copyNumber, Title = title, Author = author
        };
        db.Books.Add(book);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is SqliteException { SqliteExtendedErrorCode: 2067 })
        {
            return Duplicate();
        }

        return Results.Created($"/api/books/{book.Id}",
            new BookDto(book.Id, book.CopyNumber, book.Title, book.Author));
    }

    private static IResult Duplicate() => Results.Conflict(
        new ApiError("conflict", "Eksemplarnummeret findes allerede."));
}
