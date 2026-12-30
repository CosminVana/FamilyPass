using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Maintenance;

public class VaultAccessExpiryJob(
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    TimeProvider timeProvider)
{
    public async Task<int> RunAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var invitationsOpenSince = VaultInvitations.OpenSince(now);
        var ended = await applicationDbContext.VaultMembers
            .Include(m => m.Vault)
            .Include(m => m.User)
            .Where(m => (m.ExpiresAt != null && m.ExpiresAt <= now)
                || (m.Status == VaultMemberStatus.Invited && m.CreatedAt <= invitationsOpenSince))
            .ToListAsync(cancellationToken);
        if (ended.Count == 0)
            return 0;

        var expired = ended.Where(m => m.ExpiresAt <= now).ToList();
        foreach (var invitation in ended.Except(expired))
        {
            applicationDbContext.VaultMembers.Remove(invitation);
            await auditService.LogAsync(AuditAction.VaultInvitationExpired, AuditTargetType.Vault, invitation.VaultId,
                new VaultMemberAuditDetails(invitation.UserId, invitation.Permission.ToString()), actorUserId: null, cancellationToken);
        }

        foreach (var member in expired)
        {
            applicationDbContext.VaultMembers.Remove(member);
            if (member.Status == VaultMemberStatus.Active)
                member.Vault.RotationPending = true;

            await auditService.LogAsync(AuditAction.VaultMemberExpired, AuditTargetType.Vault, member.VaultId,
                new VaultMemberAuditDetails(member.UserId, member.Permission.ToString()), actorUserId: null, cancellationToken);
        }

        var expiredKeys = expired.Select(m => new { m.VaultId, m.UserId }).ToList();
        var vaultIds = expiredKeys.Select(k => k.VaultId).Distinct().ToList();
        var userIds = expiredKeys.Select(k => k.UserId).Distinct().ToList();
        var favorites = await applicationDbContext.UserItemPreferences
            .Where(p => userIds.Contains(p.UserId) && vaultIds.Contains(p.Item.VaultId))
            .Select(p => new { Preference = p, p.Item.VaultId })
            .ToListAsync(cancellationToken);
        foreach (var favorite in favorites.Where(f => expiredKeys.Any(k => k.VaultId == f.VaultId && k.UserId == f.Preference.UserId)))
            applicationDbContext.UserItemPreferences.Remove(favorite.Preference);

        var managers = await applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => vaultIds.Contains(m.VaultId)
                && m.Permission == VaultPermission.Manage
                && m.Status == VaultMemberStatus.Active
                && (m.ExpiresAt == null || m.ExpiresAt > now))
            .Select(m => new { m.VaultId, m.User.Email })
            .ToListAsync(cancellationToken);
        foreach (var member in expired)
        {
            var name = member.User.DisplayName ?? member.User.Email ?? "a member";
            foreach (var manager in managers.Where(m => m.VaultId == member.VaultId && m.Email is not null))
                emailService.Enqueue(EmailTemplates.VaultAccessEnded(manager.Email!, name));
        }

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return 0;
        }

        return ended.Count;
    }
}