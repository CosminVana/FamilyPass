namespace VanaCosmin.Family.Common.Crypto;

public static class CryptoBlob
{
    public const byte CurrentVersion = 0x01;
    public const int NonceLength = 24;
    public const int TagLength = 16;
    public const int KeyLength = 32;

    public const int MinLength = 1 + NonceLength + TagLength;

    public const int WrappedKeyLength = 1 + NonceLength + KeyLength + TagLength;

    public const int SealedVaultKeyLength = 16 + 4 + KeyLength + 48;

    public const int DefaultMaxPayloadLength = 64 * 1024;

    public static bool HasValidHeader(ReadOnlySpan<byte> blob) =>
        blob.Length >= MinLength && blob[0] == CurrentVersion;

    public static bool IsValidPayload(ReadOnlySpan<byte> blob, int maxLength = DefaultMaxPayloadLength) =>
        HasValidHeader(blob) && blob.Length <= maxLength;

    public static bool IsValidWrappedKey(ReadOnlySpan<byte> blob) =>
        blob.Length == WrappedKeyLength && blob[0] == CurrentVersion;

    public static bool IsValidSealedVaultKey(ReadOnlySpan<byte> blob) => blob.Length == SealedVaultKeyLength;
}