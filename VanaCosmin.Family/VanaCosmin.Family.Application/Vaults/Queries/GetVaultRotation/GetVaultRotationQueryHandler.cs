using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Services;

namespace VanaCosmin.Family.Application.Vaults.Queries.GetVaultRotation;

public class GetVaultRotationQueryHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    TimeProvider timeProvider)
    : IQueryHandler<GetVaultRotationQuery, VaultRotationSnapshotDto?>
{
    public async Task<VaultRotationSnapshotDto?> Handle(GetVaultRotationQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireManageAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var vault = await applicationDbContext.Vaults
            .AsNoTracking()
            .SingleOrDefaultAsync(v => v.Id == request.VaultId, cancellationToken);
        if (vault is null)
            return null;

        var members = await applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => m.VaultId == vault.Id && (m.ExpiresAt == null || m.ExpiresAt > now))
            .OrderBy(m => m.CreatedAt)
            .ThenBy(m => m.UserId)
            .Select(m => new VaultMemberDto
            {
                UserId = m.UserId,
                Email = m.User.Email ?? string.Empty,
                DisplayName = m.User.DisplayName,
                Permission = m.Permission,
                Status = m.Status,
                InvitedByUserId = m.InvitedByUserId,
                ExpiresAt = m.ExpiresAt,
            })
            .ToArrayAsync(cancellationToken);

        var items = await applicationDbContext.Items
            .AsNoTracking()
            .Where(i => i.VaultId == vault.Id)
            .OrderBy(i => i.CreatedAt)
            .ThenBy(i => i.Id)
            .Select(i => new VaultRotationSnapshotItemDto
            {
                Id = i.Id,
                Revision = i.Revision,
                EncryptedItemKey = i.EncryptedItemKey,
                ItemKeyVaultKeyVersion = i.ItemKeyVaultKeyVersion,
                EncryptedPayload = i.EncryptedPayload,
                DeletedAt = i.DeletedAt,
                Revisions = i.Revisions
                    .OrderBy(r => r.Revision)
                    .Select(r => new VaultRotationRevisionDto { Revision = r.Revision, EncryptedPayload = r.EncryptedPayload })
                    .ToArray(),
            })
            .ToArrayAsync(cancellationToken);

        var folders = await applicationDbContext.Folders
            .AsNoTracking()
            .Where(f => f.VaultId == vault.Id)
            .OrderBy(f => f.Id)
            .Select(f => new VaultRotationSnapshotFolderDto { Id = f.Id, EncryptedName = f.EncryptedName, KeyVersion = f.KeyVersion })
            .ToArrayAsync(cancellationToken);

        return new VaultRotationSnapshotDto
        {
            CurrentKeyVersion = vault.CurrentKeyVersion,
            RosterVersion = vault.RosterVersion,
            EncryptedMetadata = vault.EncryptedMetadata,
            EncryptedRoster = vault.EncryptedRoster,
            Members = members,
            Items = items,
            Folders = folders,
        };
    }
}