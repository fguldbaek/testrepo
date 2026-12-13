using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using SchoolLoans.Api.Data;

namespace SchoolLoans.Tests;

public sealed class TestAppFactory : WebApplicationFactory<Program>
{
    private readonly string directory;
    private readonly string connectionString;

    public TestAppFactory()
    {
        directory = Path.Combine(Path.GetTempPath(), "SchoolLoans.Tests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(directory);
        connectionString = SqliteOperations.ConnectionString(
            $"Data Source={Path.Combine(directory, "test.db")};Pooling=False");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, configuration) =>
            configuration.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:Default"] = connectionString
            }));
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing) Cleanup();
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        Cleanup();
    }

    private void Cleanup()
    {
        if (Directory.Exists(directory)) Directory.Delete(directory, recursive: true);
    }
}
