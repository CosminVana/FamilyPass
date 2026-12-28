using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Common.Crypto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Services;

public static class VaultRosters
{
    public static bool TryApply(Vault vault, VaultRosterDto roster)
    {
        if (roster.RosterVersion != vault.RosterVersion + 1)
            return false;

        vault.EncryptedRoster = roster.EncryptedRoster;
        vault.RosterVersion = roster.RosterVersion;
        return true;
    }

    public static bool IsValidRoster(byte[]? roster) =>
        roster is not null && CryptoBlob.IsValidPayload(roster, VaultErrors.MaxEncryptedRosterLength);

    public static async Task<bool> WouldLoseLastManagerAsync(
        IQueryable<VaultMember> members, Guid vaultId, Guid userId, DateTime now, CancellationToken cancellationToken,
        bool keepOneManager = false)
    {
        var others = members.Where(m => m.VaultId == vaultId && m.UserId != userId && (m.ExpiresAt == null || m.ExpiresAt > now));
        if (!await others.AnyAsync(cancellationToken))
            return keepOneManager;
        return !await others.AnyAsync(m => m.Permission == VaultPermission.Manage
            && m.Status == VaultMemberStatus.Active
            && m.ExpiresAt == null, cancellationToken);
    }

    public static bool HoldsOrAwaitsKey(VaultMemberStatus status) =>
        status is VaultMemberStatus.Active or VaultMemberStatus.PendingKey;
}