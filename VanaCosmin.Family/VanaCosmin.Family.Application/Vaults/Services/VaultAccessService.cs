using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Services;

[MapServiceDependency(nameof(VaultAccessService))]
public class VaultAccessService(IApplicationDbContext applicationDbContext, TimeProvider timeProvider) : IVaultAccessService
{
    public Task<VaultMembership?> GetMembershipAsync(Guid vaultId, Guid userId, CancellationToken cancellationToken) =>
        ActiveMemberships(userId)
            .Where(m => m.VaultId == vaultId)
            .Select(m => new VaultMembership(m.VaultId, m.UserId, m.Permission, m.Vault.Type, m.Vault.CurrentKeyVersion))
            .SingleOrDefaultAsync(cancellationToken);

    public Task<HashSet<Guid>> GetAccessibleAsync(IReadOnlyCollection<Guid> vaultIds, Guid userId, CancellationToken cancellationToken) =>
        ActiveMemberships(userId)
            .Where(m => vaultIds.Contains(m.VaultId))
            .Select(m => m.VaultId)
            .ToHashSetAsync(cancellationToken);

    private IQueryable<VaultMember> ActiveMemberships(Guid userId)
    {
        var now = timeProvider.GetUtcNow().UtcDateTime;

        return applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => m.UserId == userId
                && m.Status == VaultMemberStatus.Active
                && (m.ExpiresAt == null || m.ExpiresAt > now));
    }

    public Task<VaultMembership?> RequireViewAsync(Guid vaultId, Guid userId, CancellationToken cancellationToken) =>
        RequireAsync(vaultId, userId, VaultPermission.View, cancellationToken);

    public Task<VaultMembership?> RequireEditAsync(Guid vaultId, Guid userId, CancellationToken cancellationToken) =>
        RequireAsync(vaultId, userId, VaultPermission.Edit, cancellationToken);

    public Task<VaultMembership?> RequireManageAsync(Guid vaultId, Guid userId, CancellationToken cancellationToken) =>
        RequireAsync(vaultId, userId, VaultPermission.Manage, cancellationToken);

    private async Task<VaultMembership?> RequireAsync(Guid vaultId, Guid userId, VaultPermission required, CancellationToken cancellationToken)
    {
        var membership = await GetMembershipAsync(vaultId, userId, cancellationToken);
        if (membership is null)
            return null;

        return membership.Permission >= required ? membership : throw new ForbiddenException();
    }
}