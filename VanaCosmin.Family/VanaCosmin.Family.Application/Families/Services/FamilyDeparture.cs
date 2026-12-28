using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Services;

public static class FamilyDeparture
{
    public static async Task<List<Guid>> BlockingVaultsAsync(
        IApplicationDbContext applicationDbContext, Guid familyId, Guid userId, DateTime now, CancellationToken cancellationToken)
    {
        var managed = await applicationDbContext.VaultMembers
            .Where(m => m.UserId == userId
                && m.Vault.OwnerFamilyId == familyId
                && m.Permission == VaultPermission.Manage
                && m.Status == VaultMemberStatus.Active
                && m.ExpiresAt == null)
            .Select(m => m.VaultId)
            .ToListAsync(cancellationToken);

        List<Guid> blocking = [];
        foreach (var vaultId in managed)
        {
            if (await VaultRosters.WouldLoseLastManagerAsync(applicationDbContext.VaultMembers, vaultId, userId, now, cancellationToken, keepOneManager: true))
                blocking.Add(vaultId);
        }
        return blocking;
    }

    public static async Task<List<Guid>> LeaveVaultsAsync(
        IApplicationDbContext applicationDbContext,
        IAuditService auditService,
        IEmailService emailService,
        Guid familyId,
        Guid userId,
        AuditAction action,
        Guid actorUserId,
        DateTime now,
        CancellationToken cancellationToken)
    {
        var rows = await applicationDbContext.VaultMembers
            .Include(m => m.Vault)
            .Where(m => m.UserId == userId && m.Vault.OwnerFamilyId == familyId)
            .ToListAsync(cancellationToken);
        foreach (var row in rows)
            await VaultMemberRemoval.ApplyAsync(applicationDbContext, auditService, emailService, row.Vault, row, action, actorUserId, now, cancellationToken);
        return [.. rows.Select(r => r.VaultId)];
    }
}