using Microsoft.Data.Sqlite;

namespace SchoolLoans.Api.Data;

public static class SqliteOperations
{
    public static string ConnectionString(string? configured)
    {
        var connection = new SqliteConnectionStringBuilder(
            string.IsNullOrWhiteSpace(configured) ? "Data Source=schoolloans.db" : configured)
        {
            ForeignKeys = true,
            DefaultTimeout = 5
        };
        return connection.ToString();
    }

    public static SqliteException? FindSqliteException(Exception exception)
    {
        for (Exception? current = exception; current is not null; current = current.InnerException)
            if (current is SqliteException sqlite) return sqlite;
        return null;
    }

    public static bool UniqueViolation(Exception exception, string column)
    {
        var sqlite = FindSqliteException(exception);
        return sqlite is { SqliteExtendedErrorCode: 2067 }
            && sqlite.Message.Contains($"UNIQUE constraint failed: {column}'", StringComparison.Ordinal);
    }

    // Retry hele operationen uden en omgivende transaktion med et gammelt læsesnapshot.
    public static async Task<T> ExecuteAsync<T>(Func<Task<T>> operation,
        CancellationToken cancellationToken = default)
    {
        for (var attempt = 0; ; attempt++)
        {
            cancellationToken.ThrowIfCancellationRequested();
            try { return await operation(); }
            catch (Exception exception) when (attempt < 2 &&
                FindSqliteException(exception)?.SqliteErrorCode is 5 or 6)
            {
                await Task.Delay(TimeSpan.FromMilliseconds(50 * (attempt + 1)), cancellationToken);
            }
        }
    }
}
