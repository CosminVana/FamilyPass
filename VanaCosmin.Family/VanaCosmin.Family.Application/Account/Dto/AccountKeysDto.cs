using System.Text.Json.Serialization;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Dto;

public sealed record AccountKeysDto
{
    public Guid UserId { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public KdfAlgorithm KdfAlgorithm { get; init; }

    public byte[] KdfSalt { get; init; } = [];
    public int KdfMemoryKiB { get; init; }
    public int KdfIterations { get; init; }

    public byte[] EncryptedAccountKey { get; init; } = [];

    public int AccountKeyVersion { get; init; }

    public DateTime AccountKeyCreatedAt { get; init; }

    public int MasterPasswordVersion { get; init; }
    public byte[] PublicEncryptionKey { get; init; } = [];
    public byte[] PublicSigningKey { get; init; } = [];
    public byte[] PublicKeySignature { get; init; } = [];
    public byte[] EncryptedPrivateEncryptionKey { get; init; } = [];
    public byte[] EncryptedPrivateSigningKey { get; init; } = [];

    public byte[]? EncryptedContacts { get; init; }

    public byte[] RowVersion { get; init; } = [];
}