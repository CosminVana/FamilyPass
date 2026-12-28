using System.Security.Cryptography;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public static class CryptoBlobFactory
{
    public const byte FormatVersion = 0x01;
    public const int NonceLength = 24;
    public const int TagLength = 16;
    public const int Overhead = 1 + NonceLength + TagLength;

    public const int WrappedKeyLength = Overhead + 32;

    public static byte[] Create(int plaintextLength, byte version = FormatVersion)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(plaintextLength);
        return OfTotalLength(plaintextLength + Overhead, version);
    }

    public static byte[] OfTotalLength(int totalLength, byte version = FormatVersion)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(totalLength, 1);
        var blob = RandomNumberGenerator.GetBytes(totalLength);
        blob[0] = version;
        return blob;
    }

    public static byte[] WrappedKey(byte version = FormatVersion) => Create(32, version);
}