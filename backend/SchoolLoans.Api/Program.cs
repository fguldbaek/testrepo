using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Data;
using SchoolLoans.Api.Modules;

var builder = WebApplication.CreateBuilder(args);
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
});
builder.Services.AddDbContext<SchoolDbContext>(options =>
    options.UseSqlite(builder.Configuration.GetConnectionString("SchoolLoans")
        ?? "Data Source=schoolloans.db;Foreign Keys=True"));

var app = builder.Build();
using (var scope = app.Services.CreateScope())
{
    scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Database.EnsureCreated();
}

app.MapGet("/", () => Results.Ok(new { name = "SchoolLoans", status = "ok" }));

var moduleTypes = typeof(IModule).Assembly.GetTypes()
    .Where(type => type.IsClass && !type.IsAbstract && type.IsPublic
        && typeof(IModule).IsAssignableFrom(type))
    .OrderBy(type => type.FullName, StringComparer.Ordinal);
foreach (var type in moduleTypes)
{
    var module = (IModule)Activator.CreateInstance(type)!;
    module.MapEndpoints(app);
}

app.Run();

public partial class Program { }
