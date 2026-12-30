using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Commands.DeleteAccount;

public class DeleteAccountCommandHandler(
    IApplicationDbContext applicationDbContext,
    UserManager<ApplicationUser> userManager,
    IAuditService auditService,
    IEmailService emailService,
    AccountEraser accountEraser,
    TimeProvider timeProvider)
    : ICommandHandler<DeleteAccountCommand, CommandResponse<AccountDeletionBlockersDto>?>
{
    public async Task<CommandResponse<AccountDeletionBlockersDto>?> Handle(DeleteAccountCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var user = await userManager.FindByIdAsync(userId.ToString());
        if (user is null)
            return null;

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var email = user.Email;
        AccountErasure erasure;
        await using (var transaction = await applicationDbContext.BeginTransactionAsync(cancellationToken))
        {
            var blockers = await AccountDeletionBlockers.LoadAsync(applicationDbContext, userId, now, cancellationToken);
            if (!blockers.CanDelete)
                return Blocked(blockers);

            erasure = await accountEraser.DetachAsync(user, AuditAction.FamilyLeft, userId, now, cancellationToken);
            await auditService.LogAsync(AuditAction.AccountDeleted, AuditTargetType.User, userId, erasure.Details, userId, cancellationToken);

            try
            {
                await accountEraser.EraseAsync(user, cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }
            catch (DbUpdateException)
            {
                await transaction.RollbackAsync(cancellationToken);
                return Blocked(await AccountDeletionBlockers.LoadAsync(applicationDbContext, userId, now, cancellationToken));
            }
        }

        accountEraser.ForgetSessions(erasure);
        if (email is not null)
            emailService.Enqueue(EmailTemplates.AccountDeleted(email, now));

        return CommandResponse<AccountDeletionBlockersDto>.Ok(new AccountDeletionBlockersDto());
    }

    private static CommandResponse<AccountDeletionBlockersDto> Blocked(AccountDeletionBlockersDto blockers) =>
        CommandResponse<AccountDeletionBlockersDto>.Failed(
            [new ValidationFailure(AccountErrors.ConflictKey, AccountErrors.DeletionBlocked)], blockers);
}