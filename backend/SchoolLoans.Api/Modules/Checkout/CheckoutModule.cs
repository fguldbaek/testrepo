using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using SchoolLoans.Api.Modules;

namespace SchoolLoans.Api.Modules.Checkout;

public sealed class CheckoutModule : IModule
{
    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/loans", CreateAsync);
    }

    private static async Task<IResult> CreateAsync(HttpRequest request, SchoolDbContext db, CancellationToken cancellationToken)
    {
        if (!request.HasJsonContentType())
            return Invalid();

        JsonElement body;
        try
        {
            body = await request.ReadFromJsonAsync<JsonElement>(cancellationToken);
        }
        catch (JsonException)
        {
            return Invalid();
        }
        catch (BadHttpRequestException)
        {
            return Invalid();
        }

        if (!TryId(body, "bookId", out var bookId) || !TryId(body, "borrowerId", out var borrowerId))
            return Invalid();

        if (!await db.Books.AnyAsync(book => book.Id == bookId, cancellationToken))
            return Results.NotFound(new ApiError("not_found", "Bogeksemplaret findes ikke."));
        if (!await db.Borrowers.AnyAsync(borrower => borrower.Id == borrowerId, cancellationToken))
            return Results.NotFound(new ApiError("not_found", "Eleven findes ikke."));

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
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is SqliteException sqlite &&
            sqlite.SqliteErrorCode == 19 && sqlite.SqliteExtendedErrorCode == 2067 &&
            sqlite.Message.Contains("Loans.BookId", StringComparison.OrdinalIgnoreCase))
        {
            return Results.Conflict(new ApiError("conflict", "Bogeksemplaret er allerede udlånt."));
        }

        return Results.Created($"/api/loans/{loan.Id}", new LoanDto(
            loan.Id, loan.BookId, loan.BorrowerId, loan.BorrowedAt, loan.ReturnedAt));
    }

    private static bool TryId(JsonElement body, string name, out Guid id)
    {
        id = Guid.Empty;
        return body.ValueKind == JsonValueKind.Object &&
            body.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String &&
            Guid.TryParse(value.GetString(), out id) && id != Guid.Empty;
    }

    private static IResult Invalid() => Results.BadRequest(new ApiError(
        "validation_error", "Vælg et bogeksemplar og en elev med gyldige UUID'er."));
}
