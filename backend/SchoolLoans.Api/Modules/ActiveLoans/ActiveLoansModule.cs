using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using SchoolLoans.Api.Modules;

namespace SchoolLoans.Api.Modules.ActiveLoans;

public sealed class ActiveLoansModule : IModule
{
    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/loans", async (
            SchoolDbContext db, bool? active, CancellationToken cancellationToken) =>
        {
            var query = db.Loans.AsNoTracking();
            if (active != false)
                query = query.Where(loan => loan.ReturnedAt == null);

            // SQLite cannot sort DateTimeOffset directly. Sort the materialized rows.
            var loans = await query.ToListAsync(cancellationToken);
            return Results.Ok(loans
                .OrderByDescending(loan => loan.BorrowedAt)
                .ThenBy(loan => loan.Id)
                .Select(loan => new LoanDto(
                    loan.Id, loan.BookId, loan.BorrowerId,
                    loan.BorrowedAt, loan.ReturnedAt))
                .ToArray());
        });
    }
}
