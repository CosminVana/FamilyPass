using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Services;

public sealed record VaultMembership(Guid VaultId, Guid UserId, VaultPermission Permission, VaultType VaultType, int CurrentKeyVersion);

public interface IVaultAccessService
{
    Task<VaultMembership?> GetMembershipAsync(Guid vaultId, Guid userId, CancellationToken cancellationToken);

    Task<HashSet<Guid>> GetAccessibleAsync(IReadOnlyCollection<Guid> vaultIds, Guid userId, CancellationToken cancellationToken);

    Task<VaultMembership?> RequireViewAsync(Guid vaultId, Guid userId, CancellationToken cancellationToken);

    Task<VaultMembership?> RequireEditAsync(Guid vaultId, Guid userId, CancellationToken cancellationToken);

    Task<VaultMembership?> RequireManageAsync(Guid vaultId, Guid userId, CancellationToken cancellationToken);
}