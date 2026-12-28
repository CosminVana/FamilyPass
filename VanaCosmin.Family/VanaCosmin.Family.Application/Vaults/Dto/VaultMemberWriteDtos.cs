using System.Text.Json.Serialization;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Dto;

public record VaultRosterDto
{
    public byte[] EncryptedRoster { get; init; } = [];

    public int RosterVersion { get; init; }
}

public sealed record VaultInviteDto : VaultRosterDto
{
    public Guid UserId { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public VaultPermission Permission { get; init; }

    public DateTime? ExpiresAt { get; init; }
}

public sealed record VaultMemberUpdateDto : VaultRosterDto
{
    [JsonConverter(typeof(JsonStringEnumConverter))]
    public VaultPermission Permission { get; init; }

    public DateTime? ExpiresAt { get; init; }
}

public sealed record VaultMemberKeyDto
{
    public byte[] EncryptedVaultKey { get; init; } = [];

    public int KeyVersion { get; init; }

    public byte[] GrantSignature { get; init; } = [];
}

public sealed record OwnVaultKeyDto
{
    public byte[] EncryptedVaultKey { get; init; } = [];

    public int KeyVersion { get; init; }
}