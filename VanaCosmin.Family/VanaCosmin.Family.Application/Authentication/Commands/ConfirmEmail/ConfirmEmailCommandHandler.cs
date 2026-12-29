using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Authentication.Commands.UserLogin;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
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
    public const string WrongPassword = "That is not the login password of this registration.";

    public const string PasswordKey = nameof(ConfirmEmailCommand.LoginPassword);

    public async Task<CommandResponse> Handle(ConfirmEmailCommand request, CancellationToken cancellationToken)
    {
        var user = await userManager.FindByIdAsync(request.UserId.ToString());
        if (user is null)
            return CommandResponse.Failed(InvalidLink);

        if (await userManager.IsEmailConfirmedAsync(user))
            return CommandResponse.Ok();

        if (!await IsValidTokenAsync(user, request.Token))
            return CommandResponse.Failed(InvalidLink);

        if (await userManager.IsLockedOutAsync(user))
            return Failure(UserLoginCommandHandler.LockedOutKey, UserLoginCommandHandler.LockedOut);

        if (!await userManager.CheckPasswordAsync(user, request.LoginPassword))
            return await RejectPasswordAsync(user, cancellationToken);

        await userManager.ResetAccessFailedCountAsync(user);

        var result = await userManager.ConfirmEmailAsync(user, request.Token);
        if (!result.Succeeded)
            return CommandResponse.Failed(InvalidLink);

        await auditService.LogAsync(AuditAction.EmailConfirmed, AuditTargetType.User, user.Id,
            actorUserId: user.Id, cancellationToken: cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        return CommandResponse.Ok();
    }

    private Task<bool> IsValidTokenAsync(ApplicationUser user, string token) =>
        userManager.VerifyUserTokenAsync(user, userManager.Options.Tokens.EmailConfirmationTokenProvider,
            UserManager<ApplicationUser>.ConfirmEmailTokenPurpose, token);

    private async Task<CommandResponse> RejectPasswordAsync(ApplicationUser user, CancellationToken cancellationToken)
    {
        await userManager.AccessFailedAsync(user);
        var lockedOut = await userManager.IsLockedOutAsync(user);

        var details = new SignInAuditDetails(null);
        await auditService.LogAsync(AuditAction.SignInFailed, AuditTargetType.User, user.Id, details, user.Id, cancellationToken);
        if (lockedOut)
            await auditService.LogAsync(AuditAction.AccountLockedOut, AuditTargetType.User, user.Id, details, user.Id, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        return lockedOut
            ? Failure(UserLoginCommandHandler.LockedOutKey, UserLoginCommandHandler.LockedOut)
            : Failure(PasswordKey, WrongPassword);
    }

    private static CommandResponse Failure(string key, string message) =>
        CommandResponse.Failed([new ValidationFailure(key, message)]);
}