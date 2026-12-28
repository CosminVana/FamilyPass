using Cortex.Mediator.Commands;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Queries.GetAccount;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Commands.UpdateAccount;

public class UpdateAccountCommandHandler(UserManager<ApplicationUser> userManager, IAuditService auditService, IApplicationDbContext applicationDbContext)
    : ICommandHandler<UpdateAccountCommand, CommandResponse<AccountDto>?>
{
    public async Task<CommandResponse<AccountDto>?> Handle(UpdateAccountCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var user = await userManager.FindByIdAsync(userId.ToString());
        if (user is null)
            return null;

        var name = request.Account.Name?.Trim();
        user.DisplayName = string.IsNullOrEmpty(name) ? null : name;
        await auditService.LogAsync(AuditAction.AccountUpdated, AuditTargetType.User, userId, actorUserId: userId, cancellationToken: cancellationToken);
        var result = await userManager.UpdateAsync(user);
        if (!result.Succeeded)
            return CommandResponse<AccountDto>.Failed([.. result.Errors.Select(e => e.Description)]);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        var query = new GetAccountQuery();
        query.SetExecutingUser(request.User);
        return CommandResponse<AccountDto>.Ok((await new GetAccountQueryHandler(userManager).Handle(query, cancellationToken))!);
    }
}