using System.Text.Json;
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
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/books", CreateBook);
    }

    private static async Task<IResult> CreateBook(
        HttpRequest httpRequest, SchoolDbContext db, CancellationToken cancellationToken)
    {
        CreateBookRequest? request;
        try
        {
            request = await JsonSerializer.DeserializeAsync<CreateBookRequest>(
                httpRequest.Body, JsonOptions, cancellationToken);
        }
        catch (JsonException)
        {
            return Results.BadRequest(new ApiError("validation_error", "Body skal indeholde gyldig JSON med eksemplarnummer, titel og forfatter som tekst."));
        }

        var copyNumber = request?.CopyNumber?.Trim();
        var title = request?.Title?.Trim();
        var author = request?.Author?.Trim();
        if (string.IsNullOrEmpty(copyNumber) || string.IsNullOrEmpty(title) || string.IsNullOrEmpty(author))
        {
            return Results.BadRequest(new ApiError("validation_error", "Eksemplarnummer, titel og forfatter skal udfyldes."));
        }

        var book = new Book
        {
            Id = Guid.NewGuid(),
            CopyNumber = copyNumber,
            Title = title,
            Author = author
        };
        db.Books.Add(book);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is SqliteException { SqliteExtendedErrorCode: 2067 })
        {
            return Results.Conflict(new ApiError("duplicate_copy_number", "Eksemplarnummeret findes allerede."));
        }

        return Results.Created($"/api/books/{book.Id}",
            new BookDto(book.Id, book.CopyNumber, book.Title, book.Author));
    }
}
