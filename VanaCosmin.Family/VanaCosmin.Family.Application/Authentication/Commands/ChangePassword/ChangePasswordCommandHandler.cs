using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Commands.ChangePassword;

public class ChangePasswordCommandHandler(
    UserManager<ApplicationUser> userManager,
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    SessionValidator sessionValidator,
    TimeProvider timeProvider)
    : ICommandHandler<ChangePasswordCommand, CommandResponse>
{
    public const string WrongCurrentPassword = "The current password is not correct.";
    public const string LockedOut = "Too many failed attempts. Try again in 15 minutes.";

    public const string LockedOutKey = "LockedOut";

    public async Task<CommandResponse> Handle(ChangePasswordCommand request, CancellationToken cancellationToken)
    {
        var user = request.User is null ? null : await userManager.FindByIdAsync(request.User.Id);
        if (user is null)
            throw new UnauthorizedAccessException("Sign in to continue.");

        if (await userManager.IsLockedOutAsync(user))
            return Failure(LockedOutKey, LockedOut);

        if (!await userManager.CheckPasswordAsync(user, request.CurrentPassword))
        {
            await userManager.AccessFailedAsync(user);
            return await userManager.IsLockedOutAsync(user)
                ? Failure(LockedOutKey, LockedOut)
                : Failure(nameof(ChangePasswordCommand.CurrentPassword), WrongCurrentPassword);
        }

        var result = await userManager.ChangePasswordAsync(user, request.CurrentPassword, request.NewPassword);
        if (!result.Succeeded)
            return CommandResponse.Failed(result.Errors.Select(e => new ValidationFailure(
                e.Code.StartsWith("Password", StringComparison.Ordinal) ? nameof(ChangePasswordCommand.NewPassword) : string.Empty,
                e.Description)));

        await userManager.ResetAccessFailedCountAsync(user);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var currentSessionId = TokenService.GetSessionId(request.User!.Principal);
        var ended = await SessionRevocation.EndOthersAsync(
            applicationDbContext, user.Id, currentSessionId, user.SecurityStamp ?? string.Empty, now, cancellationToken);
        sessionValidator.Forget(ended);
        await KnownDevices.ForgetOthersAsync(applicationDbContext, user.Id, currentSessionId, cancellationToken);

        await auditService.LogAsync(AuditAction.LoginPasswordChanged, AuditTargetType.User, user.Id,
            new SessionsRevokedAuditDetails(ended.Count), user.Id, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        if (user.Email is not null)
            emailService.Enqueue(EmailTemplates.LoginPasswordChanged(user.Email, now));

        return CommandResponse.Ok();
    }

    private static CommandResponse Failure(string key, string message) =>
        CommandResponse.Failed([new ValidationFailure(key, message)]);
}