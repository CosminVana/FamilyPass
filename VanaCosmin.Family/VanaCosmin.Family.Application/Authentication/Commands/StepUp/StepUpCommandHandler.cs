using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Commands.StepUp;

public class StepUpCommandHandler(
    UserManager<ApplicationUser> userManager,
    TokenService tokenService,
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    TimeProvider timeProvider)
    : ICommandHandler<StepUpCommand, CommandResponse<TokenDto>>
{
    public const string WrongPassword = "That login password is not correct.";
    public const string LockedOut = "Too many failed attempts. Try again in 15 minutes.";

    public const string PasswordKey = nameof(StepUpCommand.Password);
    public const string LockedOutKey = "LockedOut";

    public async Task<CommandResponse<TokenDto>> Handle(StepUpCommand request, CancellationToken cancellationToken)
    {
        var user = request.User is null ? null : await userManager.FindByIdAsync(request.User.Id);
        var sessionId = request.User is null ? null : TokenService.GetSessionId(request.User.Principal);
        if (user is null || sessionId is null)
            throw new UnauthorizedAccessException("Sign in to continue.");

        if (await userManager.IsLockedOutAsync(user))
            return Failure(LockedOutKey, LockedOut);

        var details = new StepUpAuditDetails(sessionId.Value);

        if (!await userManager.CheckPasswordAsync(user, request.Password))
        {
            await userManager.AccessFailedAsync(user);
            var lockedOut = await userManager.IsLockedOutAsync(user);

            await auditService.LogAsync(AuditAction.StepUpFailed, AuditTargetType.Session, sessionId.Value, details, user.Id, cancellationToken);
            if (lockedOut)
                await auditService.LogAsync(AuditAction.AccountLockedOut, AuditTargetType.User, user.Id, details, user.Id, cancellationToken);
            await applicationDbContext.SaveChangesAsync(cancellationToken);

            return lockedOut ? Failure(LockedOutKey, LockedOut) : Failure(PasswordKey, WrongPassword);
        }

        await userManager.ResetAccessFailedCountAsync(user);

        await auditService.LogAsync(AuditAction.StepUp, AuditTargetType.Session, sessionId.Value, details, user.Id, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        var roles = await userManager.GetRolesAsync(user);
        var token = tokenService.GenerateTokenResponse(user, roles, sessionId.Value, timeProvider.GetUtcNow().UtcDateTime);

        return CommandResponse<TokenDto>.Ok(token);
    }

    private static CommandResponse<TokenDto> Failure(string key, string message) =>
        CommandResponse<TokenDto>.Failed([new ValidationFailure(key, message)]);
}