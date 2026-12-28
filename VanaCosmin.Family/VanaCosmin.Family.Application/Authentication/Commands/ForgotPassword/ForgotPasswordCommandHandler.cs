using Cortex.Mediator.Commands;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Commands.ForgotPassword;

public class ForgotPasswordCommandHandler(
    UserManager<ApplicationUser> userManager,
    IEmailService emailService,
    FrontendConfig frontendConfig)
    : ICommandHandler<ForgotPasswordCommand, CommandResponse>
{
    public const string ResetPath = "/reset-password";

    public async Task<CommandResponse> Handle(ForgotPasswordCommand request, CancellationToken cancellationToken)
    {
        var user = await userManager.FindByEmailAsync(request.Email);
        if (user?.Email is null || !await userManager.IsEmailConfirmedAsync(user))
            return CommandResponse.Ok();

        var token = await userManager.GeneratePasswordResetTokenAsync(user);
        var link = frontendConfig.Link(ResetPath, [new("userId", user.Id.ToString()), new("token", token)]);
        emailService.Enqueue(EmailTemplates.ResetLoginPassword(user.Email, link));

        return CommandResponse.Ok();
    }
}