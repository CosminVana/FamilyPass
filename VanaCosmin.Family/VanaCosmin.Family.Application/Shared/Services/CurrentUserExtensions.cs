using VanaCosmin.Family.Common.Identity;

namespace VanaCosmin.Family.Application.Shared.Services;

public static class CurrentUserExtensions
{
    public static Guid RequireUserId(this ICurrentUser? user) =>
        user is not null && Guid.TryParse(user.Id, out var id)
            ? id
            : throw new UnauthorizedAccessException("Sign in to continue.");
}