using System.Text.Json.Serialization;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Dto;

public sealed record VaultRotationSnapshotDto
{
    public int CurrentKeyVersion { get; init; }
    public int RosterVersion { get; init; }
    public byte[] EncryptedMetadata { get; init; } = [];
    public byte[] EncryptedRoster { get; init; } = [];
    public VaultMemberDto[] Members { get; init; } = [];
    public VaultRotationSnapshotItemDto[] Items { get; init; } = [];
    public VaultRotationSnapshotFolderDto[] Folders { get; init; } = [];
}

public sealed record VaultRotationSnapshotItemDto
{
    public Guid Id { get; init; }
    public int Revision { get; init; }
    public byte[] EncryptedItemKey { get; init; } = [];
    public int ItemKeyVaultKeyVersion { get; init; }
    public byte[] EncryptedPayload { get; init; } = [];
    public DateTime? DeletedAt { get; init; }
    public VaultRotationRevisionDto[] Revisions { get; init; } = [];
}

public sealed record VaultRotationSnapshotFolderDto
{
    public Guid Id { get; init; }
    public byte[] EncryptedName { get; init; } = [];
    public int KeyVersion { get; init; }
}

public sealed record VaultRotationRevisionDto
{
    public int Revision { get; init; }
    public byte[] EncryptedPayload { get; init; } = [];
}

public sealed record VaultRotationDto
{
    public int ExpectedKeyVersion { get; init; }

    public int NewKeyVersion { get; init; }

    public byte[] EncryptedMetadata { get; init; } = [];

    public byte[] EncryptedRoster { get; init; } = [];

    public int RosterVersion { get; init; }

    public VaultRotationMemberDto[] Members { get; init; } = [];

    public VaultRotationItemDto[] Items { get; init; } = [];

    public VaultRotationFolderDto[] Folders { get; init; } = [];
}

public sealed record VaultRotationMemberDto
{
    public Guid UserId { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public WrapType WrapType { get; init; }

    public byte[] EncryptedVaultKey { get; init; } = [];

    public byte[]? GrantSignature { get; init; }
}

public sealed record VaultRotationItemDto
{
    public Guid Id { get; init; }

    public int Revision { get; init; }

    public byte[] EncryptedItemKey { get; init; } = [];

    public byte[] EncryptedPayload { get; init; } = [];

    public VaultRotationRevisionDto[] Revisions { get; init; } = [];
}

public sealed record VaultRotationFolderDto
{
    public Guid Id { get; init; }

    public byte[] EncryptedName { get; init; } = [];
}