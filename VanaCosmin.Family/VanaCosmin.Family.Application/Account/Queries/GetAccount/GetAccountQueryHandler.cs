using Cortex.Mediator.Queries;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Queries.GetAccount;

public class GetAccountQueryHandler(UserManager<ApplicationUser> userManager) : IQueryHandler<GetAccountQuery, AccountDto?>
{
    public async Task<AccountDto?> Handle(GetAccountQuery request, CancellationToken cancellationToken)
    {
        var user = await userManager.FindByIdAsync(request.User.RequireUserId().ToString());
        return user is null
            ? null
            : new AccountDto
            {
                Email = user.Email ?? string.Empty,
                Name = user.DisplayName,
                EmailConfirmed = user.EmailConfirmed,
                CreatedAt = user.CreatedAt,
                PendingEmail = user.PendingEmail,
            };
    }
}