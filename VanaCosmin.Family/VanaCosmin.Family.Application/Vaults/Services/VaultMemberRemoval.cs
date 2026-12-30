using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Services;

public static class VaultMemberRemoval
{
    public static async Task ApplyAsync(
        IApplicationDbContext applicationDbContext,
        IAuditService auditService,
        IEmailService emailService,
        Vault vault,
        VaultMember member,
        AuditAction action,
        Guid actorUserId,
        DateTime now,
        CancellationToken cancellationToken)
    {
        var name = await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => k.UserId == member.UserId)
            .Select(k => k.User.DisplayName ?? k.User.Email)
            .SingleOrDefaultAsync(cancellationToken) ?? "A member";

        applicationDbContext.VaultMembers.Remove(member);
        if (member.Status == VaultMemberStatus.Active)
            vault.RotationPending = true;
        if (vault.Type == VaultType.Shared)
            applicationDbContext.Vaults.Update(vault);

        var favorites = await applicationDbContext.UserItemPreferences
            .Where(p => p.UserId == member.UserId && p.Item.VaultId == vault.Id)
            .ToListAsync(cancellationToken);
        foreach (var favorite in favorites)
            applicationDbContext.UserItemPreferences.Remove(favorite);

        await auditService.LogAsync(action, AuditTargetType.Vault, vault.Id,
            new VaultMemberAuditDetails(member.UserId, member.Permission.ToString()), actorUserId, cancellationToken);

        var managers = await applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => m.VaultId == vault.Id
                && m.UserId != member.UserId
                && m.UserId != actorUserId
                && m.Permission == VaultPermission.Manage
                && m.Status == VaultMemberStatus.Active
                && (m.ExpiresAt == null || m.ExpiresAt > now))
            .Select(m => m.User.Email)
            .ToListAsync(cancellationToken);
        foreach (var email in managers.OfType<string>())
            emailService.Enqueue(EmailTemplates.VaultMemberLeft(email, name));
    }
}