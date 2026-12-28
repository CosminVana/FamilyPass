using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Common.Crypto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Services;

public sealed record VaultRotationResult(ValidationFailure? Failure, int ItemCount, int HolderCount)
{
    public bool Succeeded => Failure is null;
}

public static class VaultRotations
{
    public static async Task<VaultRotationResult> ApplyAsync(
        IApplicationDbContext applicationDbContext,
        Vault vault,
        VaultRotationDto dto,
        Guid userId,
        byte[] granterSigningKey,
        DateTime now,
        CancellationToken cancellationToken)
    {
        if (dto.ExpectedKeyVersion != vault.CurrentKeyVersion || dto.NewKeyVersion != vault.CurrentKeyVersion + 1)
            return Conflict(VaultErrors.RotationVersion);
        if (!VaultRosters.TryApply(vault, new VaultRosterDto { EncryptedRoster = dto.EncryptedRoster, RosterVersion = dto.RosterVersion }))
            return Conflict(VaultErrors.RosterChanged);

        var members = await applicationDbContext.VaultMembers
            .Where(m => m.VaultId == vault.Id)
            .ToListAsync(cancellationToken);
        foreach (var expired in members.Where(m => m.ExpiresAt <= now).ToList())
        {
            applicationDbContext.VaultMembers.Remove(expired);
            members.Remove(expired);
        }

        var holders = members.Where(m => m.Status == VaultMemberStatus.Active).ToList();
        var envelopes = dto.Members.GroupBy(m => m.UserId).ToDictionary(g => g.Key, g => g.First());
        if (envelopes.Count != dto.Members.Length || envelopes.Count != holders.Count
            || holders.Any(h => !envelopes.ContainsKey(h.UserId)))
            return Conflict(VaultErrors.RotationMembers);

        var recipientIds = holders.Where(h => h.UserId != userId).Select(h => h.UserId).ToList();
        var encryptionKeys = await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => recipientIds.Contains(k.UserId))
            .ToDictionaryAsync(k => k.UserId, k => k.PublicEncryptionKey, cancellationToken);

        foreach (var holder in holders)
        {
            var envelope = envelopes[holder.UserId];
            if (holder.UserId == userId)
            {
                if (envelope.WrapType != WrapType.AccountKey || !CryptoBlob.IsValidWrappedKey(envelope.EncryptedVaultKey))
                    return Failed(VaultErrors.RotationWrap);
                holder.WrapType = WrapType.AccountKey;
                holder.GrantedByUserId = null;
                holder.GrantSignature = null;
            }
            else
            {
                if (envelope.WrapType != WrapType.SealedBox
                    || !CryptoBlob.IsValidSealedVaultKey(envelope.EncryptedVaultKey)
                    || envelope.GrantSignature is not { Length: 64 } signature
                    || !encryptionKeys.TryGetValue(holder.UserId, out var encryptionKey)
                    || !Ed25519Verifier.Verify(granterSigningKey,
                        SignedMessages.Grant(vault.Id, dto.NewKeyVersion, holder.UserId, encryptionKey, envelope.EncryptedVaultKey), signature))
                    return Failed(VaultErrors.RotationWrap);
                holder.WrapType = WrapType.SealedBox;
                holder.GrantedByUserId = userId;
                holder.GrantSignature = signature;
            }

            holder.EncryptedVaultKey = envelope.EncryptedVaultKey;
            holder.KeyVersion = dto.NewKeyVersion;
        }

        foreach (var waiting in members.Where(m => m.Status != VaultMemberStatus.Active))
            waiting.KeyVersion = dto.NewKeyVersion;

        var items = await applicationDbContext.Items
            .Include(i => i.Revisions)
            .Where(i => i.VaultId == vault.Id)
            .ToListAsync(cancellationToken);
        var itemEntries = dto.Items.GroupBy(i => i.Id).ToDictionary(g => g.Key, g => g.ToList());
        if (itemEntries.Count != dto.Items.Length || itemEntries.Count != items.Count)
            return Conflict(VaultErrors.RotationItems);
        foreach (var item in items)
        {
            if (!itemEntries.TryGetValue(item.Id, out var entries) || entries[0] is not { } entry || entry.Revision != item.Revision)
                return Conflict(VaultErrors.RotationItems);
            var revisions = entry.Revisions.GroupBy(r => r.Revision).ToDictionary(g => g.Key, g => g.First());
            if (revisions.Count != entry.Revisions.Length || revisions.Count != item.Revisions.Count
                || item.Revisions.Any(r => !revisions.ContainsKey(r.Revision)))
                return Conflict(VaultErrors.RotationItems);

            item.EncryptedItemKey = entry.EncryptedItemKey;
            item.ItemKeyVaultKeyVersion = dto.NewKeyVersion;
            item.EncryptedPayload = entry.EncryptedPayload;
            foreach (var revision in item.Revisions)
                revision.EncryptedPayload = revisions[revision.Revision].EncryptedPayload;
        }

        var folders = await applicationDbContext.Folders
            .Where(f => f.VaultId == vault.Id)
            .ToListAsync(cancellationToken);
        var folderEntries = dto.Folders.GroupBy(f => f.Id).ToDictionary(g => g.Key, g => g.First());
        if (folderEntries.Count != dto.Folders.Length || folderEntries.Count != folders.Count
            || folders.Any(f => !folderEntries.ContainsKey(f.Id)))
            return Conflict(VaultErrors.RotationFolders);
        foreach (var folder in folders)
        {
            folder.EncryptedName = folderEntries[folder.Id].EncryptedName;
            folder.KeyVersion = dto.NewKeyVersion;
        }

        vault.EncryptedMetadata = dto.EncryptedMetadata;
        vault.CurrentKeyVersion = dto.NewKeyVersion;
        vault.RotationPending = false;
        return new VaultRotationResult(null, items.Count, holders.Count);
    }

    private static VaultRotationResult Conflict(string message) =>
        new(new ValidationFailure(VaultErrors.ConflictKey, message), 0, 0);

    private static VaultRotationResult Failed(string message) =>
        new(new ValidationFailure(nameof(VaultRotationDto.Members), message), 0, 0);
}