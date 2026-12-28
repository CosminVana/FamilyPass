using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Services;

public static class AccountDeletionBlockers
{
    public static async Task<AccountDeletionBlockersDto> LoadAsync(
        IApplicationDbContext applicationDbContext, Guid userId, DateTime now, CancellationToken cancellationToken)
    {
        var owned = await applicationDbContext.Vaults
            .AsNoTracking()
            .Where(v => v.OwnerUserId == userId)
            .Select(v => new { v.Id, v.Type })
            .ToListAsync(cancellationToken);
        var ownedIds = owned.Select(v => v.Id).ToHashSet();

        var rows = await applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => m.UserId == userId)
            .Select(m => new { m.VaultId, m.Vault.Type, m.Permission, m.Status, m.ExpiresAt })
            .ToListAsync(cancellationToken);
        List<DeletionMembershipDto> memberships = [];
        foreach (var row in rows.Where(r => !ownedIds.Contains(r.VaultId)).OrderBy(r => r.VaultId))
        {
            var expired = row.ExpiresAt is { } end && end <= now;
            var lastManager = !expired
                && row is { Permission: VaultPermission.Manage, Status: VaultMemberStatus.Active, ExpiresAt: null }
                && await VaultRosters.WouldLoseLastManagerAsync(applicationDbContext.VaultMembers.AsNoTracking(), row.VaultId, userId, now,
                    cancellationToken, keepOneManager: row.Type == VaultType.Family);
            memberships.Add(new DeletionMembershipDto
            {
                VaultId = row.VaultId,
                VaultType = row.Type,
                Permission = row.Permission,
                Status = row.Status,
                LastManager = lastManager,
                Expired = expired,
            });
        }

        var families = await applicationDbContext.FamilyMembers
            .AsNoTracking()
            .Where(m => m.UserId == userId && m.Role == FamilyRole.Owner && m.Status == FamilyMemberStatus.Accepted)
            .Select(m => new DeletionFamilyDto
            {
                FamilyId = m.FamilyId,
                Name = m.Family.Name,
                OtherMemberCount = m.Family.Members.Count(o => o.UserId != userId),
                VaultCount = applicationDbContext.Vaults.Count(v => v.OwnerFamilyId == m.FamilyId),
            })
            .ToListAsync(cancellationToken);

        return new AccountDeletionBlockersDto
        {
            PersonalVaultId = owned.Where(v => v.Type == VaultType.Personal).Select(v => (Guid?)v.Id).FirstOrDefault(),
            OwnedVaultIds = [.. owned.Where(v => v.Type != VaultType.Personal).Select(v => v.Id).Order()],
            Memberships = memberships,
            OwnedFamilies = [.. families.OrderBy(f => f.Name, StringComparer.CurrentCultureIgnoreCase)],
        };
    }
}