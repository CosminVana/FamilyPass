using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Services;

public sealed record AccountErasure(AccountDeletionAuditDetails Details, IReadOnlyList<Guid> SessionIds);

public class AccountEraser(
    IApplicationDbContext applicationDbContext,
    UserManager<ApplicationUser> userManager,
    IAuditService auditService,
    SessionValidator sessionValidator)
{
    public async Task<AccountErasure> DetachAsync(
        ApplicationUser user, AuditAction familyAction, Guid actorUserId, DateTime now, CancellationToken cancellationToken)
    {
        var sessionIds = await applicationDbContext.RefreshTokens
            .Where(t => t.UserId == user.Id)
            .Select(t => t.SessionId)
            .Distinct()
            .ToListAsync(cancellationToken);

        var familiesLeft = await LeaveFamiliesAsync(user.Id, familyAction, actorUserId, cancellationToken);
        var invitationsRevoked = await ClearInvitationsAsync(user, now, cancellationToken);
        return new AccountErasure(new AccountDeletionAuditDetails(familiesLeft, invitationsRevoked, sessionIds.Count), sessionIds);
    }

    public async Task EraseAsync(ApplicationUser user, CancellationToken cancellationToken)
    {
        await applicationDbContext.SaveChangesAsync(cancellationToken);
        await AccountAuditTrail.AnonymizeAsync(applicationDbContext, user.Id, cancellationToken);
        applicationDbContext.RefreshTokens.RemoveRange(
            await applicationDbContext.RefreshTokens.Where(t => t.UserId == user.Id).ToListAsync(cancellationToken));
        applicationDbContext.UserItemPreferences.RemoveRange(
            await applicationDbContext.UserItemPreferences.Where(p => p.UserId == user.Id).ToListAsync(cancellationToken));
        applicationDbContext.UserPreferences.RemoveRange(
            await applicationDbContext.UserPreferences.Where(p => p.UserId == user.Id).ToListAsync(cancellationToken));
        applicationDbContext.UserKeys.RemoveRange(
            await applicationDbContext.UserKeys.Where(k => k.UserId == user.Id).ToListAsync(cancellationToken));

        var deleted = await userManager.DeleteAsync(user);
        if (!deleted.Succeeded)
            throw new InvalidOperationException($"Identity refused to delete the user: {string.Join(", ", deleted.Errors.Select(e => e.Code))}");
    }

    public void ForgetSessions(AccountErasure erasure)
    {
        foreach (var sessionId in erasure.SessionIds)
            sessionValidator.Forget(sessionId);
    }

    private async Task<int> LeaveFamiliesAsync(Guid userId, AuditAction action, Guid actorUserId, CancellationToken cancellationToken)
    {
        var memberships = await applicationDbContext.FamilyMembers.Where(m => m.UserId == userId).ToListAsync(cancellationToken);
        foreach (var membership in memberships)
        {
            applicationDbContext.FamilyMembers.Remove(membership);
            if (membership.Status == FamilyMemberStatus.Accepted)
                await auditService.LogAsync(action, AuditTargetType.Family, membership.FamilyId,
                    new FamilyMemberAuditDetails(userId, membership.Role.ToString()), actorUserId, cancellationToken);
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
}