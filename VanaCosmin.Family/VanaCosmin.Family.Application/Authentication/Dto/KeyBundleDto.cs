namespace VanaCosmin.Family.Application.Authentication.Dto;

public sealed record KeyBundleDto
{
    public Guid UserId { get; init; }

    public byte[] KdfSalt { get; init; } = [];
    public int KdfMemoryKiB { get; init; }
    public int KdfIterations { get; init; }

    public byte[] EncryptedAccountKey { get; init; } = [];

    public byte[] PublicEncryptionKey { get; init; } = [];
    public byte[] PublicSigningKey { get; init; } = [];

    public byte[] PublicKeySignature { get; init; } = [];

    public byte[] EncryptedPrivateEncryptionKey { get; init; } = [];

    public byte[] EncryptedPrivateSigningKey { get; init; } = [];

    public byte[] EncryptedContacts { get; init; } = [];

    public PersonalVaultDto PersonalVault { get; init; } = new();
}

public sealed record PersonalVaultDto
{
    public Guid Id { get; init; }

    public byte[] EncryptedMetadata { get; init; } = [];

    public byte[] EncryptedRoster { get; init; } = [];

    public byte[] EncryptedVaultKey { get; init; } = [];
}