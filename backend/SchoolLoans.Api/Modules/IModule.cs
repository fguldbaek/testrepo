using Microsoft.AspNetCore.Routing;

namespace SchoolLoans.Api.Modules;

public interface IModule
{
    void MapEndpoints(IEndpointRouteBuilder endpoints);
}
