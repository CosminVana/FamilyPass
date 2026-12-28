using Cortex.Mediator.Queries;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Queries.GetAccount;

public class GetAccountQueryHandler(UserManager<ApplicationUser> userManager) : IQueryHandler<GetAccountQuery, AccountDto?>
{
    public async Task<AccountDto?> Handle(GetAccountQuery request, CancellationToken cancellationToken)
    {
        if (request.User is null)
            return null;

        var user = await userManager.FindByIdAsync(request.User.Id);
        if (user == null)
            return null;

        var roles = await userManager.GetRolesAsync(user);
        var accountDto = new AccountDto
        {
            Id = user.Id,
            Email = user.Email,
            Roles = [.. roles]
        };

        return accountDto;
    }
}