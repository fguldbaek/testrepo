using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;

namespace SchoolLoans.Api.Modules.Checkout;

public sealed class CheckoutModule : IModule
{
    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/loans", CreateAsync);
    }

    private static async Task<IResult> CreateAsync(HttpRequest request, SchoolDbContext db, CancellationToken cancellationToken)
    {
        JsonElement body;
        try
        {
            using var document = await JsonDocument.ParseAsync(request.Body, cancellationToken: cancellationToken);
            body = document.RootElement.Clone();
        }
        catch (JsonException)
        {
            return Results.BadRequest(new ApiError("invalid_loan", "Request-body skal indeholde gyldig JSON med bookId og borrowerId."));
        }

        if (!TryReadId(body, "bookId", out var bookId) ||
            !TryReadId(body, "borrowerId", out var borrowerId))
        {
            return Results.BadRequest(new ApiError("invalid_loan", "Bog og elev skal være gyldige UUID'er."));
        }

        if (!await db.Books.AnyAsync(book => book.Id == bookId, cancellationToken))
            return Results.NotFound(new ApiError("book_not_found", "Bogeksemplaret findes ikke."));

        if (!await db.Borrowers.AnyAsync(borrower => borrower.Id == borrowerId, cancellationToken))
            return Results.NotFound(new ApiError("borrower_not_found", "Eleven findes ikke."));

        var loan = new Loan
        {
            Id = Guid.NewGuid(),
            BookId = bookId,
            BorrowerId = borrowerId,
            BorrowedAt = DateTimeOffset.UtcNow,
            ReturnedAt = null
        };
        db.Loans.Add(loan);

        try
        {
            // The database index arbitrates concurrent requests; a preliminary read cannot do that.
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when
            (exception.InnerException is SqliteException { SqliteExtendedErrorCode: 2067 })
        {
            return Results.Conflict(new ApiError("book_already_on_loan", "Bogeksemplaret er allerede udlånt."));
        }
        catch (DbUpdateException exception) when
            (exception.InnerException is SqliteException { SqliteExtendedErrorCode: 787 })
        {
            return Results.NotFound(new ApiError("reference_not_found", "Bogeksemplaret eller eleven findes ikke længere."));
        }

        return Results.Created($"/api/loans/{loan.Id}", new LoanDto(
            loan.Id, loan.BookId, loan.BorrowerId, loan.BorrowedAt, loan.ReturnedAt));
    }

    private static bool TryReadId(JsonElement body, string property, out Guid id)
    {
        id = Guid.Empty;
        return body.ValueKind == JsonValueKind.Object &&
               body.TryGetProperty(property, out var value) &&
               value.ValueKind == JsonValueKind.String &&
               Guid.TryParse(value.GetString(), out id) &&
               id != Guid.Empty;
    }
}
