using Cortex.Mediator.Commands;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Commands.ConfirmEmail;

public class ConfirmEmailCommandHandler(
    UserManager<ApplicationUser> userManager,
    IApplicationDbContext applicationDbContext,
    IAuditService auditService)
    : ICommandHandler<ConfirmEmailCommand, CommandResponse>
{
    public const string InvalidLink = "This link is not valid or has expired. Request a new one.";

    public async Task<CommandResponse> Handle(ConfirmEmailCommand request, CancellationToken cancellationToken)
    {
        var user = await userManager.FindByIdAsync(request.UserId.ToString());
        if (user is null)
            return CommandResponse.Failed(InvalidLink);

        if (await userManager.IsEmailConfirmedAsync(user))
            return CommandResponse.Ok();

        var result = await userManager.ConfirmEmailAsync(user, request.Token);
        if (!result.Succeeded)
            return CommandResponse.Failed(InvalidLink);

        await auditService.LogAsync(AuditAction.EmailConfirmed, AuditTargetType.User, user.Id,
            actorUserId: user.Id, cancellationToken: cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        return CommandResponse.Ok();
    }
}