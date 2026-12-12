using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Contracts;
using SchoolLoans.Api.Data;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class BorrowerRegistrationTests
{
    [Fact]
    public async Task Valid_borrower_is_trimmed_created_and_listed()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/borrowers", new CreateBorrowerRequest(" 001 ", " Ada Jensen "));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<BorrowerDto>();
        Assert.NotNull(created);
        Assert.NotEqual(Guid.Empty, created.Id);
        Assert.Equal("001", created.StudentNumber);
        Assert.Equal("Ada Jensen", created.Name);
        var listed = await client.GetFromJsonAsync<BorrowerDto[]>("/api/borrowers");
        Assert.NotNull(listed);
        Assert.Equal(created, Assert.Single(listed));
    }

    [Theory]
    [InlineData("", "Ada")]
    [InlineData("   ", "Ada")]
    [InlineData("001", "")]
    [InlineData("001", "  ")]
    [InlineData(null, "Ada")]
    [InlineData("001", null)]
    public async Task Empty_fields_return_validation_error_without_inserting(string? number, string? name)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/borrowers", new { studentNumber = number, name });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var error = await response.Content.ReadFromJsonAsync<ApiError>();
        Assert.Equal("validation_error", error!.Code);
        using var scope = factory.Services.CreateScope();
        Assert.Equal(0, await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Borrowers.CountAsync());
    }

    [Fact]
    public async Task Duplicate_trimmed_number_returns_conflict_without_extra_row()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var first = await client.PostAsJsonAsync("/api/borrowers", new CreateBorrowerRequest("001", "Ada"));
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        var response = await client.PostAsJsonAsync("/api/borrowers", new CreateBorrowerRequest(" 001 ", "Else"));
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("conflict", (await response.Content.ReadFromJsonAsync<ApiError>())!.Code);
        var borrowers = await client.GetFromJsonAsync<BorrowerDto[]>("/api/borrowers");
        Assert.Equal("Ada", Assert.Single(borrowers!).Name);
    }

    [Fact]
    public async Task Concurrent_duplicate_requests_create_exactly_one_borrower()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var responses = await Task.WhenAll(
            client.PostAsJsonAsync("/api/borrowers", new CreateBorrowerRequest("001", "Ada")),
            client.PostAsJsonAsync("/api/borrowers", new CreateBorrowerRequest("001", "Else")));
        Assert.Single(responses.Where(x => x.StatusCode == HttpStatusCode.Created));
        Assert.Single(responses.Where(x => x.StatusCode == HttpStatusCode.Conflict));
        using var scope = factory.Services.CreateScope();
        Assert.Equal(1, await scope.ServiceProvider.GetRequiredService<SchoolDbContext>().Borrowers.CountAsync());
    }

    [Fact]
    public async Task Numbers_are_case_sensitive_and_empty_list_is_supported()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        Assert.Empty((await client.GetFromJsonAsync<BorrowerDto[]>("/api/borrowers"))!);
        foreach (var number in new[] { "a1", "A1" })
        {
            var response = await client.PostAsJsonAsync("/api/borrowers", new CreateBorrowerRequest(number, "Ada"));
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        }
        Assert.Equal(2, (await client.GetFromJsonAsync<BorrowerDto[]>("/api/borrowers"))!.Length);
    }
}
