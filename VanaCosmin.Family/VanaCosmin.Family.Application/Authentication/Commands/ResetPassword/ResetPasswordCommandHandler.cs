using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Commands.ResetPassword;

public class ResetPasswordCommandHandler(
    UserManager<ApplicationUser> userManager,
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    SessionValidator sessionValidator,
    TimeProvider timeProvider)
    : ICommandHandler<ResetPasswordCommand, CommandResponse>
{
    public const string InvalidLink = "This link is not valid or has expired. Request a new one.";

    public async Task<CommandResponse> Handle(ResetPasswordCommand request, CancellationToken cancellationToken)
    {
        var user = await userManager.FindByIdAsync(request.UserId.ToString());
        if (user is null || !await userManager.IsEmailConfirmedAsync(user))
            return CommandResponse.Failed(InvalidLink);

        var result = await userManager.ResetPasswordAsync(user, request.Token, request.NewPassword);
        if (!result.Succeeded)
        {
            if (result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.InvalidToken)))
                return CommandResponse.Failed(InvalidLink);

            return CommandResponse.Failed(result.Errors.Select(e => new ValidationFailure(
                e.Code.StartsWith("Password", StringComparison.Ordinal) ? nameof(ResetPasswordCommand.NewPassword) : string.Empty,
                e.Description)));
        }

        await userManager.SetLockoutEndDateAsync(user, null);
        await userManager.ResetAccessFailedCountAsync(user);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var ended = await SessionRevocation.EndOthersAsync(
            applicationDbContext, user.Id, keepSessionId: null, user.SecurityStamp ?? string.Empty, now, cancellationToken);
        sessionValidator.Forget(ended);
        await KnownDevices.ForgetOthersAsync(applicationDbContext, user.Id, currentSessionId: null, cancellationToken);

        await auditService.LogAsync(AuditAction.LoginPasswordReset, AuditTargetType.User, user.Id,
            new SessionsRevokedAuditDetails(ended.Count), user.Id, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        if (user.Email is not null)
            emailService.Enqueue(EmailTemplates.LoginPasswordChanged(user.Email, now));

        return CommandResponse.Ok();
    }
}