using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;

namespace SchoolLoans.Api.Modules.Returns;

public sealed class ReturnsModule : IModule
{
    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/loans/{id}/return", ReturnAsync);
    }

    private static async Task<IResult> ReturnAsync(string id, SchoolDbContext db, CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(id, out var loanId) || loanId == Guid.Empty)
            return Results.BadRequest(new ApiError("validation", "Vælg et gyldigt udlån."));

        var now = DateTimeOffset.UtcNow;
        await db.Loans.Where(x => x.Id == loanId && x.ReturnedAt == null)
            .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.ReturnedAt, (DateTimeOffset?)now), cancellationToken);

        var loan = await db.Loans.AsNoTracking().SingleOrDefaultAsync(x => x.Id == loanId, cancellationToken);
        return loan is null
            ? Results.NotFound(new ApiError("not_found", "Udlånet findes ikke."))
            : Results.Ok(new Loan(loan.Id, loan.BookId, loan.BorrowerId, loan.BorrowedAt, loan.ReturnedAt));
    }
}
