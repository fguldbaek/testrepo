using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;

namespace SchoolLoans.Api.Modules.ActiveLoans;

public sealed class ActiveLoansModule : IModule
{
    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/loans", async (SchoolDbContext db, CancellationToken cancellationToken) =>
        {
            var entities = await db.Loans.AsNoTracking()
                .Where(loan => loan.ReturnedAt == null)
                .ToListAsync(cancellationToken);
            var loans = entities.OrderBy(loan => loan.BorrowedAt)
                .ThenBy(loan => loan.Id)
                .Select(loan => new Loan(loan.Id, loan.BookId, loan.BorrowerId,
                    loan.BorrowedAt, loan.ReturnedAt));
            return Results.Ok(loans);
        });
    }
}
