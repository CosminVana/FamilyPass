using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Users.Services;

public sealed record FamilyHandOver(FamilyMember Owner, IReadOnlyList<FamilyMember> Candidates);

public sealed record UserDeletionPlan(
    IReadOnlyList<Vault> DeletedVaults,
    IReadOnlyList<VaultMember> LeftVaults,
    IReadOnlyList<Vault> VaultsInUse,
    IReadOnlyList<FamilyEntity> DeletedFamilies,
    IReadOnlyList<FamilyEntity> LeftFamilies,
    IReadOnlyList<FamilyHandOver> HandOvers)
{
    public static async Task<UserDeletionPlan> LoadAsync(
        IApplicationDbContext applicationDbContext, Guid userId, DateTime now, CancellationToken cancellationToken)
    {
        var memberships = await applicationDbContext.FamilyMembers
            .Include(m => m.Family)
            .ThenInclude(f => f.Members)
            .ThenInclude(m => m.User)
            .Where(m => m.UserId == userId && m.Status == FamilyMemberStatus.Accepted)
            .OrderBy(m => m.Family.Name)
            .ToListAsync(cancellationToken);
        var handOvers = memberships
            .Where(m => m.Role == FamilyRole.Owner)
            .Select(m => new FamilyHandOver(m, [.. m.Family.Members.Where(o => o.UserId != userId && o.Status == FamilyMemberStatus.Accepted)]))
            .ToList();
        var deletedFamilies = handOvers.Where(h => h.Candidates.Count == 0).Select(h => h.Owner.Family).ToList();
        var deletedFamilyIds = deletedFamilies.Select(f => (Guid?)f.Id).ToList();

        var vaults = await applicationDbContext.Vaults
            .Include(v => v.OwnerFamily)
            .Include(v => v.Members)
            .ThenInclude(m => m.User)
            .Where(v => v.OwnerUserId == userId
                || v.Members.Any(m => m.UserId == userId)
                || deletedFamilyIds.Contains(v.OwnerFamilyId))
            .OrderBy(v => v.Id)
            .ToListAsync(cancellationToken);

        List<Vault> deletedVaults = [];
        List<VaultMember> leftVaults = [];
        List<Vault> vaultsInUse = [];
        foreach (var vault in vaults)
        {
            var member = vault.Members.SingleOrDefault(m => m.UserId == userId);
            var goesWithTheUser = member is null
                || vault.OwnerUserId == userId
                || deletedFamilyIds.Contains(vault.OwnerFamilyId)
                || await IsLastManagerAsync(applicationDbContext, vault, member, now, cancellationToken);
            if (!goesWithTheUser)
                leftVaults.Add(member!);
            else if (OtherUsers(vault, userId, now).Any())
                vaultsInUse.Add(vault);
            else
                deletedVaults.Add(vault);
        }

        return new UserDeletionPlan(
            deletedVaults,
            leftVaults,
            vaultsInUse,
            deletedFamilies,
            [.. memberships.Where(m => m.Role != FamilyRole.Owner).Select(m => m.Family)],
            [.. handOvers.Where(h => h.Candidates.Count > 0)]);
    }

    public static IEnumerable<VaultMember> OtherUsers(Vault vault, Guid userId, DateTime now) =>
        vault.Members.Where(m => m.UserId != userId && m.Status == VaultMemberStatus.Active && (m.ExpiresAt is null || m.ExpiresAt > now));

    private static async Task<bool> IsLastManagerAsync(
        IApplicationDbContext applicationDbContext, Vault vault, VaultMember member, DateTime now, CancellationToken cancellationToken) =>
        member is { Permission: VaultPermission.Manage, Status: VaultMemberStatus.Active, ExpiresAt: null }
        && await VaultRosters.WouldLoseLastManagerAsync(applicationDbContext.VaultMembers, vault.Id, member.UserId, now, cancellationToken,
            keepOneManager: vault.Type == VaultType.Family);
}