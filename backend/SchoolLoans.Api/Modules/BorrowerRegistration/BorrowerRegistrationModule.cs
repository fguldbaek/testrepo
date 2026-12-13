using Microsoft.AspNetCore.Routing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;

namespace SchoolLoans.Api.Modules.BorrowerRegistration;

public sealed class BorrowerRegistrationModule : IModule
{
    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/borrowers", async (SchoolDbContext db, CancellationToken ct) =>
        {
            var rows = await db.Borrowers.AsNoTracking().ToListAsync(ct);
            return Results.Ok(rows.OrderBy(x => x.StudentNumber, StringComparer.Ordinal)
                .Select(x => new Borrower(x.Id, x.StudentNumber, x.Name)).ToArray());
        });
        endpoints.MapPost("/api/borrowers", Create);
    }

    private static async Task<IResult> Create(CreateBorrowerRequest request, SchoolDbContext db, CancellationToken ct)
    {
        var number = request.StudentNumber?.Trim();
        var name = request.Name?.Trim();
        if (string.IsNullOrEmpty(number) || string.IsNullOrEmpty(name))
            return Results.BadRequest(new ApiError("validation", "Udfyld elevnummer og navn."));

        var entity = new BorrowerEntity { Id = Guid.NewGuid(), StudentNumber = number, Name = name };
        db.Borrowers.Add(entity);
        for (var attempt = 0; ; attempt++)
        {
            try
            {
                await db.SaveChangesAsync(ct);
                return Results.Created("/api/borrowers", new Borrower(entity.Id, number, name));
            }
            catch (DbUpdateException ex) when (ex.InnerException is SqliteException sqlite &&
                sqlite.SqliteExtendedErrorCode == 2067 &&
                sqlite.Message.Contains("Borrowers.StudentNumber", StringComparison.Ordinal))
            {
                return Results.Conflict(new ApiError("duplicate_student_number", "Elevnummeret findes allerede. Ret elevnummeret, eller brug den registrerede elev."));
            }
            catch (DbUpdateException ex) when (ex.InnerException is SqliteException sqlite &&
                sqlite.SqliteErrorCode is 5 or 6)
            {
                if (attempt >= 2)
                    return Results.Json(new ApiError("temporarily_unavailable", "Registreringen kunne ikke gennemføres. Prøv igen."), statusCode: 503);
                await Task.Delay(TimeSpan.FromMilliseconds(40 * (attempt + 1)), ct);
            }
        }
    }
}
