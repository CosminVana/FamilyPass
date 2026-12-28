using System.Linq.Expressions;
using System.Text.Json.Serialization;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Dto;

public sealed record VaultDto
{
    public Guid Id { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public VaultType Type { get; init; }

    public Guid? OwnerUserId { get; init; }

    public string? OwnerName { get; init; }

    public Guid? OwnerFamilyId { get; init; }

    public byte[] EncryptedMetadata { get; init; } = [];

    public byte[] EncryptedRoster { get; init; } = [];

    public int RosterVersion { get; init; }
    public int CurrentKeyVersion { get; init; }
    public bool RotationPending { get; init; }

    public int MemberCount { get; init; }

    public int PendingKeyCount { get; init; }

    public byte[] RowVersion { get; init; } = [];

    public VaultMembershipDto Membership { get; init; } = new();

    public static Expression<Func<VaultMember, VaultDto>> FromMembership(DateTime now) => m => new VaultDto
    {
        Id = m.VaultId,
        Type = m.Vault.Type,
        OwnerUserId = m.Vault.OwnerUserId,
        OwnerName = m.Vault.OwnerUser == null ? null : m.Vault.OwnerUser.DisplayName ?? m.Vault.OwnerUser.Email,
        OwnerFamilyId = m.Vault.OwnerFamilyId,
        EncryptedMetadata = m.Vault.EncryptedMetadata,
        EncryptedRoster = m.Vault.EncryptedRoster,
        RosterVersion = m.Vault.RosterVersion,
        CurrentKeyVersion = m.Vault.CurrentKeyVersion,
        RotationPending = m.Vault.RotationPending,
        MemberCount = m.Vault.Members.Count(other => other.ExpiresAt == null || other.ExpiresAt > now),
        PendingKeyCount = m.Vault.Members.Count(other => other.Status == VaultMemberStatus.PendingKey
            && (other.ExpiresAt == null || other.ExpiresAt > now)),
        RowVersion = m.Vault.RowVersion,
        Membership = new VaultMembershipDto
        {
            Permission = m.Permission,
            Status = m.Status,
            KeyVersion = m.KeyVersion,
            WrapType = m.WrapType,
            EncryptedVaultKey = m.EncryptedVaultKey,
            InvitedByUserId = m.InvitedByUserId,
            GrantedByUserId = m.GrantedByUserId,
            GrantSignature = m.GrantSignature,
            ExpiresAt = m.ExpiresAt,
        },
    };
}

public sealed record VaultMembershipDto
{
    [JsonConverter(typeof(JsonStringEnumConverter))]
    public VaultPermission Permission { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public VaultMemberStatus Status { get; init; }

    public int KeyVersion { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WrapType WrapType { get; init; }

    public byte[]? EncryptedVaultKey { get; init; }

    public Guid InvitedByUserId { get; init; }

    public string? InvitedByName { get; init; }

    public Guid? GrantedByUserId { get; init; }
    public byte[]? GrantSignature { get; init; }
    public DateTime? ExpiresAt { get; init; }
}