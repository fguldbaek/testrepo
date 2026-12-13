using System.Net;
using System.Net.Http.Json;
using SchoolLoans.Api.Contracts;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class BorrowerRegistrationTests
{
    private static Task<HttpResponseMessage> Create(HttpClient client, string? number = "42", string? name = "Ada Jensen") =>
        client.PostAsJsonAsync("/api/borrowers", new CreateBorrowerRequest(number, name));

    [Fact]
    public async Task CreatesTrimmedBorrowerAndListsIt()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        Assert.Empty((await client.GetFromJsonAsync<Borrower[]>("/api/borrowers"))!);
        using var response = await Create(client, " 42 ", " Ada Jensen ");
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var saved = (await response.Content.ReadFromJsonAsync<Borrower>())!;
        Assert.NotEqual(Guid.Empty, saved.Id);
        Assert.Equal("42", saved.StudentNumber);
        Assert.Equal("Ada Jensen", saved.Name);
        Assert.Equal(saved, Assert.Single((await client.GetFromJsonAsync<Borrower[]>("/api/borrowers"))!));
    }

    private static async Task AssertInvalid(string? number, string? name)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var response = await Create(client, number, name);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("validation", (await response.Content.ReadFromJsonAsync<ApiError>())!.Code);
        Assert.Empty((await client.GetFromJsonAsync<Borrower[]>("/api/borrowers"))!);
    }

    [Fact] public Task RejectsEmptyNumber() => AssertInvalid("  ", "Ada");
    [Fact] public Task RejectsEmptyName() => AssertInvalid("42", " ");
    [Fact] public Task RejectsNullNumber() => AssertInvalid(null, "Ada");
    [Fact] public Task RejectsNullName() => AssertInvalid("42", null);

    [Fact]
    public async Task DuplicateAndRepeatedRequestsPreserveOriginal()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var first = await Create(client);
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        for (var attempt = 0; attempt < 2; attempt++)
        {
            using var duplicate = await Create(client, " 42 ", "Andet navn");
            Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
            Assert.Equal("duplicate_student_number", (await duplicate.Content.ReadFromJsonAsync<ApiError>())!.Code);
        }
        Assert.Equal("Ada Jensen", Assert.Single((await client.GetFromJsonAsync<Borrower[]>("/api/borrowers"))!).Name);
        using var corrected = await Create(client, "43");
        Assert.Equal(HttpStatusCode.Created, corrected.StatusCode);
    }

    [Fact]
    public async Task ConcurrentDuplicateCreatesExactlyOneBorrower()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var responses = await Task.WhenAll(Create(client), Create(client));
        try
        {
            Assert.Single(responses.Where(x => x.StatusCode == HttpStatusCode.Created));
            Assert.Single(responses.Where(x => x.StatusCode == HttpStatusCode.Conflict));
            Assert.Single((await client.GetFromJsonAsync<Borrower[]>("/api/borrowers"))!);
        }
        finally { foreach (var response in responses) response.Dispose(); }
    }
}
