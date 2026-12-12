using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using SchoolLoans.Api.Modules;

namespace SchoolLoans.Api.Modules.Returns;

public sealed class ReturnsModule : IModule
{
    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/loans/{id:guid}/return", ReturnAsync);
    }

    private static async Task<IResult> ReturnAsync(Guid id, SchoolDbContext db, CancellationToken cancellationToken)
    {
        var returnedAt = DateTimeOffset.UtcNow;
        // A conditional database update also preserves the timestamp across concurrent requests.
        await db.Loans
            .Where(loan => loan.Id == id && loan.ReturnedAt == null)
            .ExecuteUpdateAsync(setters => setters.SetProperty(loan => loan.ReturnedAt, (DateTimeOffset?)returnedAt), cancellationToken);

        var loan = await db.Loans.AsNoTracking().SingleOrDefaultAsync(loan => loan.Id == id, cancellationToken);
        if (loan is null)
            return Results.NotFound(new ApiError("not_found", "Udlånet findes ikke."));

        return Results.Ok(new LoanDto(loan.Id, loan.BookId, loan.BorrowerId, loan.BorrowedAt, loan.ReturnedAt));
    }
}
