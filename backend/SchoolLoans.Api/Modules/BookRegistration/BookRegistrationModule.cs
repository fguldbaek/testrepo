using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;

namespace SchoolLoans.Api.Modules.BookRegistration;

public sealed class BookRegistrationModule : IModule
{
    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/books", Create);
    }

    private static async Task<IResult> Create(
        CreateBookRequest request, SchoolDbContext db, CancellationToken cancellationToken)
    {
        var number = request.CopyNumber?.Trim();
        var title = request.Title?.Trim();
        var author = request.Author?.Trim();
        if (string.IsNullOrEmpty(number) || string.IsNullOrEmpty(title) || string.IsNullOrEmpty(author))
            return Results.BadRequest(new ApiError("validation", "Udfyld eksemplarnummer, titel og forfatter."));

        var entity = new BookEntity
        {
            Id = Guid.NewGuid(), CopyNumber = number, Title = title, Author = author
        };
        db.Books.Add(entity);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is SqliteException sqlite &&
            sqlite.SqliteExtendedErrorCode == 2067 &&
            sqlite.Message.Contains("Books.CopyNumber", StringComparison.Ordinal))
        {
            return Results.Conflict(new ApiError("duplicate_copy_number", "Eksemplarnummeret findes allerede. Vælg et andet nummer."));
        }

        return Results.Json(new Book(entity.Id, entity.CopyNumber, entity.Title, entity.Author), statusCode: 201);
    }
}
