using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Queries.GetAccount;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Commands.RequestEmailChange;

public class RequestEmailChangeCommandHandler(
    UserManager<ApplicationUser> userManager,
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    FrontendConfig frontendConfig,
    TimeProvider timeProvider)
    : ICommandHandler<RequestEmailChangeCommand, CommandResponse<AccountDto>?>
{
    public async Task<CommandResponse<AccountDto>?> Handle(RequestEmailChangeCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var user = await userManager.FindByIdAsync(userId.ToString());
        if (user?.Email is null)
            return null;

        var newEmail = request.Change.NewEmail.Trim();
        if (string.Equals(userManager.NormalizeEmail(newEmail), user.NormalizedEmail, StringComparison.Ordinal))
            return Failed(AccountErrors.SameEmail);
        var taken = await userManager.FindByEmailAsync(newEmail) is not null;

        user.PendingEmail = newEmail;
        user.PendingEmailRequestedAt = timeProvider.GetUtcNow().UtcDateTime;
        await auditService.LogAsync(AuditAction.EmailChangeRequested, AuditTargetType.User, userId, actorUserId: userId, cancellationToken: cancellationToken);
        var result = await userManager.UpdateAsync(user);
        if (!result.Succeeded)
            return CommandResponse<AccountDto>.Failed([.. result.Errors.Select(e => e.Description)]);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        var token = await userManager.GenerateChangeEmailTokenAsync(user, newEmail);
        var link = frontendConfig.Link(AccountErrors.EmailChangePath, [new("email", newEmail), new("token", token)]);
        emailService.Enqueue(taken
            ? EmailTemplates.EmailChangeToExistingAccount(newEmail)
            : EmailTemplates.ConfirmNewAccountEmail(newEmail, link));
        emailService.Enqueue(EmailTemplates.AccountEmailChangedNotice(user.Email, newEmail));

        var query = new GetAccountQuery();
        query.SetExecutingUser(request.User);
        return CommandResponse<AccountDto>.Ok((await new GetAccountQueryHandler(userManager).Handle(query, cancellationToken))!);
    }

    private static CommandResponse<AccountDto> Failed(string message) =>
        CommandResponse<AccountDto>.Failed([new ValidationFailure(nameof(EmailChangeDto.NewEmail), message)]);
}