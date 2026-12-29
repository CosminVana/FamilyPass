using VanaCosmin.Family.Application.Vaults.Dto;

namespace VanaCosmin.Family.Application.Account.Dto;

public sealed record AccountKeyRotationDto
{
    public int ExpectedAccountKeyVersion { get; init; }

    public byte[] NewAuthKey { get; init; } = [];

    public byte[] NewSalt { get; init; } = [];
    public int KdfMemoryKiB { get; init; }
    public int KdfIterations { get; init; }

    public byte[] EncryptedAccountKey { get; init; } = [];

    public byte[] PublicEncryptionKey { get; init; } = [];
    public byte[] PublicSigningKey { get; init; } = [];

    public byte[] PublicKeySignature { get; init; } = [];

    public byte[] EncryptedPrivateEncryptionKey { get; init; } = [];
    public byte[] EncryptedPrivateSigningKey { get; init; } = [];

    public byte[] EncryptedContacts { get; init; } = [];

    public RotatedOwnVaultKeyDto[] OwnVaultKeys { get; init; } = [];

    public AccountVaultRotationDto[] VaultRotations { get; init; } = [];

    public Guid[] RotationPendingVaultIds { get; init; } = [];
}

public sealed record RotatedOwnVaultKeyDto
{
    public Guid VaultId { get; init; }

    public int KeyVersion { get; init; }

    public byte[] EncryptedVaultKey { get; init; } = [];
}

public sealed record AccountVaultRotationDto
{
    public Guid VaultId { get; init; }
    public VaultRotationDto Rotation { get; init; } = new();
}

public sealed record AccountKeyVersionDto
{
    public int AccountKeyVersion { get; init; }
}