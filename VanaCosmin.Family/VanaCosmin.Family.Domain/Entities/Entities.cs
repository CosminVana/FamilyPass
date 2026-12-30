namespace VanaCosmin.Family.Domain.Entities;

public class AuditLog
{
    public Guid Id { get; set; }
    public Guid? ActorUserId { get; set; }
    public AuditAction Action { get; set; }
    public AuditTargetType TargetType { get; set; }
    public Guid? TargetId { get; set; }
    public Guid? VaultId { get; set; }
    public Guid? DestinationVaultId { get; set; }
    public DateTime Timestamp { get; set; }
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
    public string? Details { get; set; }
}

public class EmailCounter
{
    public required string Name { get; set; }
    public Guid UserId { get; set; }
    public DateTime EndsAt { get; set; }
    public int Count { get; set; }
}

public class RefreshToken
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public required byte[] TokenHash { get; set; }
    public Guid SessionId { get; set; }
    public string? DeviceName { get; set; }
    public string? UserAgent { get; set; }
    public string? IpAddress { get; set; }
    public byte[]? DeviceHash { get; set; }

    public required string SecurityStamp { get; set; }

    public DateTime SessionStartedAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime LastUsedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? RevokedAt { get; set; }
    public byte[]? ReplacedByTokenHash { get; set; }

    public ApplicationUser User { get; set; } = null!;
}

public class ReservedRegistrationId
{
    public Guid Id { get; set; }
    public required byte[] EmailHash { get; set; }
    public DateTime ExpiresAt { get; set; }
}

public class UserKeys
{
    public Guid UserId { get; set; }
    public KdfAlgorithm KdfAlgorithm { get; set; }
    public required byte[] KdfSalt { get; set; }
    public int KdfMemoryKiB { get; set; }
    public int KdfIterations { get; set; }

    public required byte[] EncryptedAccountKey { get; set; }

    public required byte[] AccountKeyAuthHash { get; set; }

    public int AccountKeyVersion { get; set; }

    public DateTime AccountKeyCreatedAt { get; set; }

    public int MasterPasswordVersion { get; set; }
    public required byte[] PublicEncryptionKey { get; set; }
    public required byte[] PublicSigningKey { get; set; }
    public required byte[] PublicKeySignature { get; set; }
    public required byte[] EncryptedPrivateEncryptionKey { get; set; }
    public required byte[] EncryptedPrivateSigningKey { get; set; }
    public byte[]? EncryptedContacts { get; set; }
    public DateTime UpdatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];

    public ApplicationUser User { get; set; } = null!;
}

public class Vault
{
    public Guid Id { get; set; }
    public VaultType Type { get; set; }
    public Guid? OwnerUserId { get; set; }
    public Guid? OwnerFamilyId { get; set; }
    public required byte[] EncryptedMetadata { get; set; }
    public required byte[] EncryptedRoster { get; set; }

    public int RosterVersion { get; set; }

    public int CurrentKeyVersion { get; set; }
    public bool RotationPending { get; set; }
    public DateTime CreatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];

    public ApplicationUser? OwnerUser { get; set; }
    public Family? OwnerFamily { get; set; }
    public ICollection<VaultMember> Members { get; set; } = [];
}

public class VaultMember
{
    public Guid VaultId { get; set; }
    public Guid UserId { get; set; }
    public VaultPermission Permission { get; set; }
    public VaultMemberStatus Status { get; set; }
    public Guid InvitedByUserId { get; set; }

    public int KeyVersion { get; set; }

    public WrapType WrapType { get; set; }

    public byte[]? EncryptedVaultKey { get; set; }

    public Guid? GrantedByUserId { get; set; }
    public byte[]? GrantSignature { get; set; }
    public DateTime? ExpiresAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];

    public Vault Vault { get; set; } = null!;
    public ApplicationUser User { get; set; } = null!;
}

public class Item
{
    public Guid Id { get; set; }
    public Guid VaultId { get; set; }

    public Guid? FolderId { get; set; }

    public required byte[] EncryptedItemKey { get; set; }

    public int ItemKeyVaultKeyVersion { get; set; }

    public required byte[] EncryptedPayload { get; set; }

    public int Revision { get; set; }

    public Guid CreatedByUserId { get; set; }
    public Guid UpdatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public DateTime? DeletedAt { get; set; }

    public Guid? DeletedByUserId { get; set; }

    public byte[] RowVersion { get; set; } = [];

    public Vault Vault { get; set; } = null!;
    public Folder? Folder { get; set; }
    public ICollection<ItemRevision> Revisions { get; set; } = [];
}

public class Folder
{
    public Guid Id { get; set; }
    public Guid VaultId { get; set; }

    public Guid? ParentFolderId { get; set; }

    public required byte[] EncryptedName { get; set; }

    public int KeyVersion { get; set; }

    public byte[] RowVersion { get; set; } = [];

    public Vault Vault { get; set; } = null!;
    public Folder? ParentFolder { get; set; }
}

public class ItemRevision
{
    public Guid ItemId { get; set; }
    public int Revision { get; set; }
    public required byte[] EncryptedPayload { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; }

    public Item Item { get; set; } = null!;
}

public class UserItemPreference
{
    public Guid UserId { get; set; }
    public Guid ItemId { get; set; }
    public bool IsFavorite { get; set; }

    public Item Item { get; set; } = null!;
    public ApplicationUser User { get; set; } = null!;
}

public class UserPreferences
{
    public const int DefaultAutoLockMinutes = 15;
    public const int MinAutoLockMinutes = 1;
    public const int MaxAutoLockMinutes = 240;

    public const int DefaultClipboardClearSeconds = 30;
    public const int MinClipboardClearSeconds = 5;
    public const int MaxClipboardClearSeconds = 300;

    public Guid UserId { get; set; }

    public int AutoLockMinutes { get; set; } = DefaultAutoLockMinutes;

    public int ClipboardClearSeconds { get; set; } = DefaultClipboardClearSeconds;

    public DateTime UpdatedAt { get; set; }

    public ApplicationUser User { get; set; } = null!;
}

public class Family
{
    public Guid Id { get; set; }
    public required string Name { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];

    public ICollection<FamilyMember> Members { get; set; } = [];
}

public class FamilyMember
{
    public Guid FamilyId { get; set; }
    public Guid UserId { get; set; }
    public FamilyRole Role { get; set; }
    public FamilyMemberStatus Status { get; set; }
    public Guid InvitedByUserId { get; set; }
    public DateTime InvitedAt { get; set; }
    public DateTime? JoinedAt { get; set; }

    public Family Family { get; set; } = null!;
    public ApplicationUser User { get; set; } = null!;
}

public class FamilyInvitation
{
    public Guid Id { get; set; }
    public Guid FamilyId { get; set; }
    public required string Email { get; set; }
    public required string NormalizedEmail { get; set; }
    public FamilyRole Role { get; set; }
    public byte[] TokenHash { get; set; } = [];
    public Guid InvitedByUserId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? AcceptedAt { get; set; }
    public Guid? AcceptedUserId { get; set; }
    public DateTime? DeclinedAt { get; set; }
    public DateTime? RevokedAt { get; set; }

    public List<PlannedVault> PlannedVaults { get; set; } = [];

    public Family Family { get; set; } = null!;
}

public class PlannedVault
{
    public Guid VaultId { get; set; }
    public VaultPermission Permission { get; set; }
}