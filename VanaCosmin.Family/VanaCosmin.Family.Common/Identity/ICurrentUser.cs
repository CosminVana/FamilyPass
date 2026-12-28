using System.Security.Claims;

namespace VanaCosmin.Family.Common.Identity;

public interface ICurrentUser
{
    string Id { get; }
    string? Name { get; }
    ClaimsPrincipal Principal { get; }
}