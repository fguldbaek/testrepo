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
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/borrowers", GetBorrowers);
        endpoints.MapPost("/api/borrowers", CreateBorrower);
    }

    private static async Task<IResult> GetBorrowers(SchoolDbContext db, CancellationToken cancellationToken)
    {
        var borrowers = await db.Borrowers.AsNoTracking()
            .OrderBy(x => x.StudentNumber)
            .Select(x => new BorrowerDto(x.Id, x.StudentNumber, x.Name))
            .ToListAsync(cancellationToken);
        return Results.Ok(borrowers);
    }

    private static async Task<IResult> CreateBorrower(
        HttpRequest httpRequest, SchoolDbContext db, CancellationToken cancellationToken)
    {
        if (!httpRequest.HasJsonContentType()) return InvalidRequest();

        CreateBorrowerRequest? request;
        try
        {
            request = await JsonSerializer.DeserializeAsync<CreateBorrowerRequest>(
                httpRequest.Body, JsonOptions, cancellationToken);
        }
        catch (JsonException)
        {
            return InvalidRequest();
        }
        catch (BadHttpRequestException)
        {
            return InvalidRequest();
        }

        if (request is null || string.IsNullOrWhiteSpace(request.StudentNumber) ||
            string.IsNullOrWhiteSpace(request.Name))
            return InvalidRequest();

        var studentNumber = request.StudentNumber.Trim();
        if (await db.Borrowers.AnyAsync(x => x.StudentNumber == studentNumber, cancellationToken))
            return Duplicate();

        var borrower = new Borrower
        {
            Id = Guid.NewGuid(),
            StudentNumber = studentNumber,
            Name = request.Name.Trim()
        };
        db.Borrowers.Add(borrower);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (
            exception.InnerException is SqliteException sqlite &&
            sqlite.SqliteErrorCode == 19 && sqlite.SqliteExtendedErrorCode == 2067)
        {
            return Duplicate();
        }

        return Results.Created("/api/borrowers", new BorrowerDto(borrower.Id, borrower.StudentNumber, borrower.Name));
    }

    private static IResult InvalidRequest() => Results.BadRequest(
        new ApiError("validation_error", "Elevnummer og navn skal udfyldes som tekst i et gyldigt JSON-objekt."));

    private static IResult Duplicate() => Results.Conflict(
        new ApiError("conflict", "Der findes allerede en elev med dette elevnummer."));
}
