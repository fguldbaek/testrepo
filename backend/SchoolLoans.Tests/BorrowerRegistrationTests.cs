using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using SchoolLoans.Api.Contracts;
using Xunit;

namespace SchoolLoans.Tests;

public sealed class BorrowerRegistrationTests
{
    [Fact]
    public async Task RegistersTrimsAndListsBorrower()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync("/api/borrowers", new CreateBorrowerRequest("  E102  ", "  Anna Jensen  "));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var borrower = await response.Content.ReadFromJsonAsync<BorrowerDto>();
        Assert.NotNull(borrower);
        Assert.NotEqual(Guid.Empty, borrower.Id);
        Assert.Equal("E102", borrower.StudentNumber);
        Assert.Equal("Anna Jensen", borrower.Name);
        var borrowers = await client.GetFromJsonAsync<BorrowerDto[]>("/api/borrowers");
        Assert.Equal(borrower, Assert.Single(borrowers!));
    }

    [Theory]
    [InlineData("", "Anna")]
    [InlineData("   ", "Anna")]
    [InlineData("E1", "")]
    [InlineData("E1", " \t ")]
    [InlineData(null, "Anna")]
    [InlineData("E1", null)]
    public async Task RejectsMissingFieldsWithoutCreatingBorrower(string? studentNumber, string? name)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync("/api/borrowers", new { studentNumber, name });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var error = await response.Content.ReadFromJsonAsync<ApiError>();
        Assert.Equal("validation_error", error!.Code);
        Assert.False(string.IsNullOrWhiteSpace(error.Message));
        Assert.Empty((await client.GetFromJsonAsync<BorrowerDto[]>("/api/borrowers"))!);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("null")]
    [InlineData("{")]
    [InlineData("{\"studentNumber\":\"E1\",\"name\":}")]
    [InlineData("{\"studentNumber\":123,\"name\":\"Anna\"}")]
    [InlineData("[]")]
    public async Task RejectsInvalidOrMissingJsonWithApiErrorWithoutCreatingBorrower(string? body)
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/borrowers");
        if (body is not null)
            request.Content = new StringContent(body, Encoding.UTF8, "application/json");

        using var response = await client.SendAsync(request);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(JsonValueKind.Object, json.RootElement.ValueKind);
        Assert.Equal("validation_error", json.RootElement.GetProperty("code").GetString());
        var message = json.RootElement.GetProperty("message");
        Assert.Equal(JsonValueKind.String, message.ValueKind);
        Assert.False(string.IsNullOrWhiteSpace(message.GetString()));
        Assert.Empty((await client.GetFromJsonAsync<BorrowerDto[]>("/api/borrowers"))!);
    }

    [Fact]
    public async Task RejectsDuplicateTrimmedNumberAndPreservesOriginal()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var first = await client.PostAsJsonAsync("/api/borrowers", new CreateBorrowerRequest("E1", "Anna"));
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        using var duplicate = await client.PostAsJsonAsync("/api/borrowers", new CreateBorrowerRequest(" E1 ", "Andet navn"));
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        var error = await duplicate.Content.ReadFromJsonAsync<ApiError>();
        Assert.Equal("duplicate_student_number", error!.Code);
        var borrowers = await client.GetFromJsonAsync<BorrowerDto[]>("/api/borrowers");
        Assert.Equal("Anna", Assert.Single(borrowers!).Name);
    }

    [Fact]
    public async Task NumbersAreCaseSensitiveAndListIsSorted()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        foreach (var number in new[] { "e1", "E2", "E1" })
        {
            using var response = await client.PostAsJsonAsync("/api/borrowers", new CreateBorrowerRequest(number, "Anna"));
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        }
        var borrowers = await client.GetFromJsonAsync<BorrowerDto[]>("/api/borrowers");
        Assert.Equal(new[] { "E1", "E2", "e1" }, borrowers!.Select(b => b.StudentNumber));
    }

    [Fact]
    public async Task ConcurrentDuplicateRequestsCreateExactlyOneBorrower()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var requests = Enumerable.Range(0, 2).Select(_ => client.PostAsJsonAsync(
            "/api/borrowers", new CreateBorrowerRequest("E1", "Anna"))).ToArray();
        var responses = await Task.WhenAll(requests);
        try
        {
            Assert.Single(responses.Where(r => r.StatusCode == HttpStatusCode.Created));
            Assert.Single(responses.Where(r => r.StatusCode == HttpStatusCode.Conflict));
            Assert.Single((await client.GetFromJsonAsync<BorrowerDto[]>("/api/borrowers"))!);
        }
        finally
        {
            foreach (var response in responses) response.Dispose();
        }
    }
}
