using Microsoft.EntityFrameworkCore;
using SchoolLoans.Api.Data;
using SchoolLoans.Api.Modules;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddDbContext<SchoolDbContext>(options =>
    options.UseSqlite(builder.Configuration.GetConnectionString("SchoolLoans")
        ?? "Data Source=schoolloans.db;Foreign Keys=True"));

var app = builder.Build();
using (var scope = app.Services.CreateScope())
{
    scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Database.EnsureCreated();
}

app.MapGet("/api/health", () => Results.Ok(new { status = "ok" }));
foreach (var type in typeof(IModule).Assembly.GetTypes()
    .Where(type => type.IsClass && !type.IsAbstract && type.IsPublic
        && typeof(IModule).IsAssignableFrom(type)
        && type.GetConstructor(Type.EmptyTypes) is not null)
    .OrderBy(type => type.FullName, StringComparer.Ordinal))
{
    ((IModule)Activator.CreateInstance(type)!).MapEndpoints(app);
}
// abb:routes
app.Run();

public partial class Program { }
