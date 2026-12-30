using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Queries.GetAccount;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Commands.ConfirmEmailChange;

public class ConfirmEmailChangeCommandHandler(
    UserManager<ApplicationUser> userManager,
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    SessionValidator sessionValidator,
    TimeProvider timeProvider)
    : ICommandHandler<ConfirmEmailChangeCommand, CommandResponse<AccountDto>?>
{
    public async Task<CommandResponse<AccountDto>?> Handle(ConfirmEmailChangeCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var user = await userManager.FindByIdAsync(userId.ToString());
        if (user?.Email is null)
            return null;

        var newEmail = request.Confirmation.Email.Trim();
        if (user.PendingEmail is null
            || !string.Equals(userManager.NormalizeEmail(user.PendingEmail), userManager.NormalizeEmail(newEmail), StringComparison.Ordinal))
            return Failed(AccountErrors.EmailChangeLink);
        if (!await userManager.VerifyUserTokenAsync(user, userManager.Options.Tokens.ChangeEmailTokenProvider,
                UserManager<ApplicationUser>.GetChangeEmailTokenPurpose(user.PendingEmail), request.Confirmation.Token))
            return Failed(AccountErrors.EmailChangeLink);
        if (await userManager.FindByEmailAsync(newEmail) is { } other && other.Id != userId)
            return CommandResponse<AccountDto>.Failed([new ValidationFailure(nameof(EmailChangeDto.NewEmail), AccountErrors.EmailTaken)]);

        var oldEmail = user.Email;
        await using var transaction = await applicationDbContext.BeginTransactionAsync(cancellationToken);
        var changed = await userManager.ChangeEmailAsync(user, user.PendingEmail, request.Confirmation.Token);
        if (!changed.Succeeded)
            return Failed(AccountErrors.EmailChangeLink);
        var renamed = await userManager.SetUserNameAsync(user, user.Email);
        if (!renamed.Succeeded)
            return Failed(AccountErrors.EmailTaken);

        user.PendingEmail = null;
        user.PendingEmailRequestedAt = null;
        await auditService.LogAsync(AuditAction.EmailChanged, AuditTargetType.User, userId, actorUserId: userId, cancellationToken: cancellationToken);
        await userManager.UpdateAsync(user);
        await applicationDbContext.SaveChangesAsync(cancellationToken);
        var ended = await SessionRevocation.EndOthersAsync(applicationDbContext, userId, TokenService.GetSessionId(request.User!.Principal),
            user.SecurityStamp ?? string.Empty, timeProvider.GetUtcNow().UtcDateTime, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        sessionValidator.Forget(ended);

        emailService.Enqueue(EmailTemplates.AccountEmailChanged(oldEmail, user.Email!));
        emailService.Enqueue(EmailTemplates.AccountEmailChanged(user.Email!, user.Email!));

        var query = new GetAccountQuery();
        query.SetExecutingUser(request.User);
        return CommandResponse<AccountDto>.Ok((await new GetAccountQueryHandler(userManager).Handle(query, cancellationToken))!);
    }

    private static CommandResponse<AccountDto> Failed(string message) =>
        CommandResponse<AccountDto>.Failed([new ValidationFailure(string.Empty, message)]);
}