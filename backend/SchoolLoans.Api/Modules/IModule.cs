using Microsoft.AspNetCore.Routing;

namespace SchoolLoans.Api.Modules;

// Implementations must be public, concrete and have a parameterless constructor.
// Endpoint dependencies are resolved through minimal API handler parameters.
public interface IModule
{
    void MapEndpoints(IEndpointRouteBuilder endpoints);
}
