using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using System.Text.Json.Nodes;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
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
    SessionValidator sessionValidator,
    TimeProvider timeProvider)
    : ICommandHandler<DeleteAccountCommand, CommandResponse<AccountDeletionBlockersDto>?>
{
    private static readonly string[] PersonalDetailProperties = ["deviceName", "email"];

    public async Task<CommandResponse<AccountDeletionBlockersDto>?> Handle(DeleteAccountCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var user = await userManager.FindByIdAsync(userId.ToString());
        if (user is null)
            return null;

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var email = user.Email;
        List<Guid> sessionIds;
        await using (var transaction = await applicationDbContext.BeginTransactionAsync(cancellationToken))
        {
            var blockers = await AccountDeletionBlockers.LoadAsync(applicationDbContext, userId, now, cancellationToken);
            if (!blockers.CanDelete)
                return Blocked(blockers);

            sessionIds = await applicationDbContext.RefreshTokens
                .Where(t => t.UserId == userId)
                .Select(t => t.SessionId)
                .Distinct()
                .ToListAsync(cancellationToken);

            var familiesLeft = await LeaveFamiliesAsync(userId, cancellationToken);
            var invitationsRevoked = await ClearInvitationsAsync(user, now, cancellationToken);
            await auditService.LogAsync(AuditAction.AccountDeleted, AuditTargetType.User, userId,
                new AccountDeletionAuditDetails(familiesLeft, invitationsRevoked, sessionIds.Count), userId, cancellationToken);

            try
            {
                await applicationDbContext.SaveChangesAsync(cancellationToken);
                await AnonymizeAuditAsync(userId, cancellationToken);
                applicationDbContext.RefreshTokens.RemoveRange(
                    await applicationDbContext.RefreshTokens.Where(t => t.UserId == userId).ToListAsync(cancellationToken));
                applicationDbContext.UserItemPreferences.RemoveRange(
                    await applicationDbContext.UserItemPreferences.Where(p => p.UserId == userId).ToListAsync(cancellationToken));
                applicationDbContext.UserPreferences.RemoveRange(
                    await applicationDbContext.UserPreferences.Where(p => p.UserId == userId).ToListAsync(cancellationToken));
                applicationDbContext.UserKeys.RemoveRange(
                    await applicationDbContext.UserKeys.Where(k => k.UserId == userId).ToListAsync(cancellationToken));

                var deleted = await userManager.DeleteAsync(user);
                if (!deleted.Succeeded)
                    throw new InvalidOperationException($"Identity refused to delete the user: {string.Join(", ", deleted.Errors.Select(e => e.Code))}");
                await transaction.CommitAsync(cancellationToken);
            }
            catch (DbUpdateException)
            {
                await transaction.RollbackAsync(cancellationToken);
                return Blocked(await AccountDeletionBlockers.LoadAsync(applicationDbContext, userId, now, cancellationToken));
            }
        }

        foreach (var sessionId in sessionIds)
            sessionValidator.Forget(sessionId);
        if (email is not null)
            emailService.Enqueue(EmailTemplates.AccountDeleted(email, now));

        return CommandResponse<AccountDeletionBlockersDto>.Ok(new AccountDeletionBlockersDto());
    }

    private async Task<int> LeaveFamiliesAsync(Guid userId, CancellationToken cancellationToken)
    {
        var memberships = await applicationDbContext.FamilyMembers.Where(m => m.UserId == userId).ToListAsync(cancellationToken);
        foreach (var membership in memberships)
        {
            applicationDbContext.FamilyMembers.Remove(membership);
            if (membership.Status == FamilyMemberStatus.Accepted)
                await auditService.LogAsync(AuditAction.FamilyLeft, AuditTargetType.Family, membership.FamilyId,
                    new FamilyMemberAuditDetails(userId, membership.Role.ToString()), userId, cancellationToken);
        }

        return memberships.Count(m => m.Status == FamilyMemberStatus.Accepted);
    }

    private async Task<int> ClearInvitationsAsync(ApplicationUser user, DateTime now, CancellationToken cancellationToken)
    {
        var normalizedEmail = user.NormalizedEmail;
        var addressed = await applicationDbContext.FamilyInvitations
            .Where(i => i.AcceptedUserId == user.Id || (normalizedEmail != null && i.NormalizedEmail == normalizedEmail))
            .ToListAsync(cancellationToken);
        applicationDbContext.FamilyInvitations.RemoveRange(addressed);

        var sent = await applicationDbContext.FamilyInvitations
            .Where(i => i.InvitedByUserId == user.Id && i.AcceptedAt == null && i.DeclinedAt == null && i.RevokedAt == null
                && i.ExpiresAt > now)
            .ToListAsync(cancellationToken);
        var revoked = 0;
        foreach (var invitation in sent.Except(addressed))
        {
            invitation.RevokedAt = now;
            revoked++;
        }

        return revoked;
    }

    private async Task AnonymizeAuditAsync(Guid userId, CancellationToken cancellationToken)
    {
        var entries = applicationDbContext.AuditLogs
            .Where(a => a.ActorUserId == userId || (a.TargetType == AuditTargetType.User && a.TargetId == userId));
        await entries.ExecuteUpdateAsync(s => s.SetProperty(a => a.IpAddress, (string?)null).SetProperty(a => a.UserAgent, (string?)null),
            cancellationToken);

        var withDetails = await entries.Where(a => a.Details != null).ToListAsync(cancellationToken);
        foreach (var entry in withDetails)
            entry.Details = WithoutPersonalData(entry.Details!);
        await applicationDbContext.SaveChangesAsync(cancellationToken);
    }

    public static string WithoutPersonalData(string details)
    {
        if (JsonNode.Parse(details) is not JsonObject json)
            return details;
        var changed = false;
        foreach (var property in PersonalDetailProperties)
            changed |= json.Remove(property);
        return changed ? json.ToJsonString() : details;
    }

    private static CommandResponse<AccountDeletionBlockersDto> Blocked(AccountDeletionBlockersDto blockers) =>
        CommandResponse<AccountDeletionBlockersDto>.Failed(
            [new ValidationFailure(AccountErrors.ConflictKey, AccountErrors.DeletionBlocked)], blockers);
}