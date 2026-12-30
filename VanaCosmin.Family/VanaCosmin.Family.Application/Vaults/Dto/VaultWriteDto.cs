using System.Text.Json.Serialization;
using VanaCosmin.Family.Application.Users.Dto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Dto;

public sealed record CreateVaultDto
{
    public Guid Id { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public VaultType Type { get; init; }

    public Guid? FamilyId { get; init; }

    public byte[] EncryptedMetadata { get; init; } = [];

    public byte[] EncryptedRoster { get; init; } = [];

    public int RosterVersion { get; init; }

    public byte[] OwnVaultKey { get; init; } = [];
}

public sealed record VaultMetadataUpdateDto
{
    public byte[] EncryptedMetadata { get; init; } = [];

    public int KeyVersion { get; init; }

    public byte[] RowVersion { get; init; } = [];
}

public sealed record VaultHandOverDto
{
    public Guid NewOwnerUserId { get; init; }

    public byte[] EncryptedMetadata { get; init; } = [];

    public int KeyVersion { get; init; }

    public byte[] RowVersion { get; init; } = [];
}

public sealed record VaultMemberDto
{
    public Guid UserId { get; init; }
    public string Email { get; init; } = string.Empty;
    public string? DisplayName { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public VaultPermission Permission { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public VaultMemberStatus Status { get; init; }

    public Guid InvitedByUserId { get; init; }
    public DateTime? ExpiresAt { get; init; }

    public UserPublicKeysDto? Keys { get; init; }
}