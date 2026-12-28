using Cortex.Mediator.Commands;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Commands.ResendEmailConfirmation;

public class ResendEmailConfirmationCommandHandler(
    UserManager<ApplicationUser> userManager,
    EmailConfirmationService emailConfirmationService)
    : ICommandHandler<ResendEmailConfirmationCommand, CommandResponse>
{
    public async Task<CommandResponse> Handle(ResendEmailConfirmationCommand request, CancellationToken cancellationToken)
    {
        var user = await userManager.FindByEmailAsync(request.Email);
        if (user is not null && !await userManager.IsEmailConfirmedAsync(user))
            await emailConfirmationService.EnqueueAsync(user);

        return CommandResponse.Ok();
    }
}