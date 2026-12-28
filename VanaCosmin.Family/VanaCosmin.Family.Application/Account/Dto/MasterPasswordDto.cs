namespace VanaCosmin.Family.Application.Account.Dto;

public sealed record MasterPasswordWrapDto
{
    public byte[] NewSalt { get; init; } = [];
    public int KdfMemoryKiB { get; init; }
    public int KdfIterations { get; init; }

    public byte[] EncryptedAccountKey { get; init; } = [];

    public int ExpectedMasterPasswordVersion { get; init; }
}

public sealed record MasterPasswordVersionDto
{
    public int MasterPasswordVersion { get; init; }
}