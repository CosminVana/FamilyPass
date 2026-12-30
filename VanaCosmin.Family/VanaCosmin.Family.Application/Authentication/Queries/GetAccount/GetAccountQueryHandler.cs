using Cortex.Mediator.Queries;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Queries.GetAccount;

public class GetAccountQueryHandler(UserManager<ApplicationUser> userManager) : IQueryHandler<GetAccountQuery, CurrentUserDto?>
{
    public async Task<CurrentUserDto?> Handle(GetAccountQuery request, CancellationToken cancellationToken)
    {
        if (request.User is null)
            return null;

        var user = await userManager.FindByIdAsync(request.User.Id);
        if (user == null)
            return null;

        var roles = await userManager.GetRolesAsync(user);
        return new CurrentUserDto
        {
            Id = user.Id,
            Email = user.Email,
            Roles = [.. roles]
        };
    }
}