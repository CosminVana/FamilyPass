using System.Security.Cryptography;
using System.Text;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Account.Services;

public class AccountKeyProtector(IServerKeyProvider serverKeyProvider)
{
    public const byte FormatVersion = 0x01;
    public const int ProtectedLength = 1 + NonceLength + CryptoBlob.WrappedKeyLength + TagLength;

    private const int NonceLength = 12;
    private const int TagLength = 16;

    private static readonly byte[] Purpose = Encoding.UTF8.GetBytes("familypass:account-key:v1:");

    public async Task<byte[]> ProtectAsync(Guid userId, byte[] encryptedAccountKey, CancellationToken cancellationToken)
    {
        if (!CryptoBlob.IsValidWrappedKey(encryptedAccountKey))
            throw new ArgumentException("Not a wrapped account key.", nameof(encryptedAccountKey));

        var key = await serverKeyProvider.GetKeyAsync(cancellationToken);
        var result = new byte[ProtectedLength];
        result[0] = FormatVersion;
        var nonce = result.AsSpan(1, NonceLength);
        RandomNumberGenerator.Fill(nonce);
        using var aes = new AesGcm(key, TagLength);
        aes.Encrypt(nonce, encryptedAccountKey, result.AsSpan(1 + NonceLength, CryptoBlob.WrappedKeyLength), result.AsSpan(^TagLength..), AssociatedData(userId));
        return result;
    }

    public async Task<byte[]> UnprotectAsync(Guid userId, byte[] stored, CancellationToken cancellationToken)
    {
        if (stored.Length != ProtectedLength || stored[0] != FormatVersion)
            throw new CryptographicException("The stored account key isn't protected with the server key.");

        var key = await serverKeyProvider.GetKeyAsync(cancellationToken);
        var result = new byte[CryptoBlob.WrappedKeyLength];
        using var aes = new AesGcm(key, TagLength);
        aes.Decrypt(stored.AsSpan(1, NonceLength), stored.AsSpan(1 + NonceLength, CryptoBlob.WrappedKeyLength), stored.AsSpan(^TagLength..), result, AssociatedData(userId));
        return result;
    }

    private static byte[] AssociatedData(Guid userId) => [.. Purpose, .. userId.ToByteArray(bigEndian: true)];
}