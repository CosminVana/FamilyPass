using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Common.Identity;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Users.Services;

public static class GlobalAdministrators
{
    public static async Task<Guid> RequireAsync(UserManager<ApplicationUser> userManager, ICurrentUser? currentUser)
    {
        var userId = currentUser.RequireUserId();
        var user = await userManager.FindByIdAsync(userId.ToString());
        if (user is null || !await userManager.IsInRoleAsync(user, Roles.GlobalAdministrator))
            throw new ForbiddenException();
        return userId;
    }
}