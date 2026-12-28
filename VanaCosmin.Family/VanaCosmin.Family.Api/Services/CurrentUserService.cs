using System.Security.Claims;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Identity;

namespace VanaCosmin.Family.Api.Services;

public class CurrentUserService(IHttpContextAccessor httpContextAccessor) : ICurrentUserService
{
    public async Task<ICurrentUser?> GetAsync()
    {
        var claimsPrincipal = GetClaimsPrincipal();

        if (claimsPrincipal?.Identity?.IsAuthenticated != true)
        {
            return await Task.FromResult<ICurrentUser?>(null);
        }

        var userId = GetUserId(claimsPrincipal);
        if (userId is null)
        {
            return await Task.FromResult<ICurrentUser?>(null);
        }

        ICurrentUser currentUser = new CurrentUser(
            userId,
            GetUserName(claimsPrincipal),
            claimsPrincipal);

        return await Task.FromResult(currentUser);
    }

    private ClaimsPrincipal? GetClaimsPrincipal() => httpContextAccessor.HttpContext?.User;

    private static string? GetUserName(ClaimsPrincipal claimsPrincipal) => claimsPrincipal.FindFirst(ClaimTypes.Name)?.Value;

    private static string? GetUserId(ClaimsPrincipal claimsPrincipal) => claimsPrincipal.FindFirst(ClaimTypes.NameIdentifier)?.Value;
}

public record CurrentUser(string Id, string? Name, ClaimsPrincipal Principal) : ICurrentUser;