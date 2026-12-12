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
        endpoints.MapGet("/api/loans", async (SchoolDbContext db, CancellationToken cancellationToken) =>
        {
            var loans = await db.Loans.AsNoTracking()
                .Where(loan => loan.ReturnedAt == null)
                .ToListAsync(cancellationToken);

            var result = loans.OrderBy(loan => loan.BorrowedAt)
                .ThenBy(loan => loan.Id)
                .Select(loan => new LoanDto(loan.Id, loan.BookId, loan.BorrowerId,
                    loan.BorrowedAt, loan.ReturnedAt))
                .ToArray();

            return Results.Ok(result);
        });
    }
}
