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
        endpoints.MapPost("/api/books", Register);
    }

    private static async Task<IResult> Register(
        HttpRequest httpRequest, SchoolDbContext db, CancellationToken cancellationToken)
    {
        if (!httpRequest.HasJsonContentType()) return InvalidRequest();

        CreateBookRequest? request;
        try
        {
            request = await JsonSerializer.DeserializeAsync<CreateBookRequest>(
                httpRequest.Body, JsonOptions, cancellationToken);
        }
        catch (JsonException)
        {
            return InvalidRequest();
        }
        catch (BadHttpRequestException)
        {
            return InvalidRequest();
        }

        if (request is null) return InvalidRequest();

        var copyNumber = request.CopyNumber?.Trim();
        var title = request.Title?.Trim();
        var author = request.Author?.Trim();
        if (string.IsNullOrWhiteSpace(copyNumber) ||
            string.IsNullOrWhiteSpace(title) || string.IsNullOrWhiteSpace(author))
        {
            return InvalidRequest();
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

    private static IResult InvalidRequest() => Results.BadRequest(
        new ApiError("validation_error", "Eksemplarnummer, titel og forfatter skal udfyldes som tekst i et gyldigt JSON-objekt."));

    private static IResult Duplicate() => Results.Conflict(
        new ApiError("conflict", "Eksemplarnummeret findes allerede."));
}
