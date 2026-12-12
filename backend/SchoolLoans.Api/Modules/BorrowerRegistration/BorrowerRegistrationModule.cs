using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using SchoolLoans.Api.Modules;

namespace SchoolLoans.Api.Modules.BorrowerRegistration;

public sealed class BorrowerRegistrationModule : IModule
{
    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/borrowers", GetBorrowers);
        endpoints.MapPost("/api/borrowers", CreateBorrower);
    }

    private static async Task<IResult> GetBorrowers(SchoolDbContext db, CancellationToken cancellationToken)
    {
        var borrowers = await db.Borrowers.AsNoTracking()
            .OrderBy(b => b.StudentNumber)
            .Select(b => new BorrowerDto(b.Id, b.StudentNumber, b.Name))
            .ToListAsync(cancellationToken);
        return Results.Ok(borrowers);
    }

    private static async Task<IResult> CreateBorrower(
        HttpRequest httpRequest, SchoolDbContext db, CancellationToken cancellationToken)
    {
        CreateBorrowerRequest? request;
        try
        {
            request = await JsonSerializer.DeserializeAsync<CreateBorrowerRequest>(
                httpRequest.Body,
                new JsonSerializerOptions(JsonSerializerDefaults.Web),
                cancellationToken);
        }
        catch (JsonException)
        {
            return InvalidBody();
        }

        if (request is null)
            return InvalidBody();

        var studentNumber = request.StudentNumber?.Trim();
        var name = request.Name?.Trim();
        if (string.IsNullOrEmpty(studentNumber) || string.IsNullOrEmpty(name))
        {
            return Results.BadRequest(new ApiError("validation_error", "Elevnummer og navn skal udfyldes."));
        }

        if (await db.Borrowers.AnyAsync(b => b.StudentNumber == studentNumber, cancellationToken))
            return Duplicate();

        var borrower = new Borrower
        {
            Id = Guid.NewGuid(),
            StudentNumber = studentNumber,
            Name = name
        };
        db.Borrowers.Add(borrower);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqliteException sqlite &&
            sqlite.SqliteErrorCode == 19 &&
            (sqlite.SqliteExtendedErrorCode == 2067 || sqlite.SqliteExtendedErrorCode == 1555))
        {
            return Duplicate();
        }

        return Results.Created("/api/borrowers", new BorrowerDto(borrower.Id, borrower.StudentNumber, borrower.Name));
    }

    private static IResult InvalidBody() => Results.BadRequest(
        new ApiError("validation_error", "Requesten skal indeholde et gyldigt JSON-objekt med elevnummer og navn."));

    private static IResult Duplicate() => Results.Conflict(
        new ApiError("duplicate_student_number", "Elevnummeret er allerede registreret."));
}
