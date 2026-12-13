using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Data;
using SchoolLoans.Api.Infrastructure;
using SchoolLoans.Api.Modules;

var builder = WebApplication.CreateBuilder(args);
if (string.IsNullOrWhiteSpace(builder.Configuration["urls"]))
    builder.WebHost.UseUrls("http://localhost:5000");

builder.Services.AddDbContext<SchoolDbContext>(options =>
    options.UseSqlite(SqliteOperations.ConnectionString(
        builder.Configuration.GetConnectionString("Default"))));
builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = true);
builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new ValidatedGuidConverter()));

var app = builder.Build();
app.UseMiddleware<ApiErrorsMiddleware>();
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
    await SqliteOperations.ExecuteAsync(async () =>
    {
        await db.Database.EnsureCreatedAsync();
        return true;
    });
}

foreach (var type in typeof(Program).Assembly.GetTypes()
    .Where(type => type.IsClass && !type.IsAbstract && typeof(IModule).IsAssignableFrom(type))
    .OrderBy(type => type.FullName, StringComparer.Ordinal))
{
    var module = (IModule)ActivatorUtilities.CreateInstance(app.Services, type);
    module.MapEndpoints(app);
}

app.Run();
public partial class Program { }
