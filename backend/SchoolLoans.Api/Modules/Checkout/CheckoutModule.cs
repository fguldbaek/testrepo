using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;

namespace SchoolLoans.Api.Modules.Checkout;

public sealed class CheckoutModule : IModule
{
    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/loans", Create);
    }

    private static async Task<IResult> Create(CreateLoanRequest request, SchoolDbContext db, CancellationToken ct)
    {
        if (request.BookId == Guid.Empty || request.BorrowerId == Guid.Empty)
            return Results.BadRequest(new ApiError("validation", "Vælg en gyldig bog og elev."));
        if (!await db.Books.AnyAsync(x => x.Id == request.BookId, ct) ||
            !await db.Borrowers.AnyAsync(x => x.Id == request.BorrowerId, ct))
            return Results.NotFound(new ApiError("not_found", "Bogen eller eleven findes ikke. Genhent valgmulighederne."));

        var entity = new LoanEntity
        {
            Id = Guid.NewGuid(), BookId = request.BookId, BorrowerId = request.BorrowerId,
            BorrowedAt = DateTimeOffset.UtcNow, ReturnedAt = null
        };
        db.Loans.Add(entity);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqliteException sql &&
            sql.SqliteExtendedErrorCode == 2067 &&
            sql.Message.Contains("Loans.BookId", StringComparison.Ordinal))
        {
            return Results.Conflict(new ApiError("book_unavailable", "Bogeksemplaret er allerede udlånt. Vælg et andet."));
        }
        return Results.Created($"/api/loans/{entity.Id}", new Loan(entity.Id, entity.BookId,
            entity.BorrowerId, entity.BorrowedAt, entity.ReturnedAt));
    }
}
