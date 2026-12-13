using System.Text.Json;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;

namespace SchoolLoans.Api.Infrastructure;

public sealed class ApiErrorsMiddleware(RequestDelegate next, ILogger<ApiErrorsMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        try { await next(context); }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested) { }
        catch (Exception exception) when (!context.Response.HasStarted)
        {
            var status = StatusCodes.Status500InternalServerError;
            var error = new ApiError("server_error", "Handlingen kunne ikke gennemføres. Prøv igen.");
            if (exception is BadHttpRequestException badRequest)
            {
                status = badRequest.StatusCode;
                error = status == 400
                    ? BindingError(exception)
                    : new ApiError("request_error", "Anmodningen kunne ikke behandles.");
            }
            else if (exception is JsonException)
            {
                status = 400;
                error = BindingError(exception);
            }
            else if (SqliteOperations.FindSqliteException(exception)?.SqliteErrorCode is 5 or 6)
            {
                status = StatusCodes.Status503ServiceUnavailable;
                error = new ApiError("database_busy", "Databasen er optaget. Prøv igen.");
                context.Response.Headers.RetryAfter = "1";
            }
            if (status >= 500) logger.LogError(exception, "API-anmodning mislykkedes");
            context.Response.StatusCode = status;
            await context.Response.WriteAsJsonAsync(error, context.RequestAborted);
        }
    }

    private static ApiError BindingError(Exception exception)
    {
        for (Exception? current = exception; current is not null; current = current.InnerException)
            if (current is JsonException && current.Message.Contains(
                ValidatedGuidConverter.InvalidId, StringComparison.Ordinal))
                return new ApiError("validation", "Vælg et gyldigt ID.");
        return new ApiError("invalid_json", "Anmodningen indeholder ugyldig JSON eller forkerte datatyper.");
    }
}
