using NSec.Cryptography;
using System.Globalization;

namespace VanaCosmin.Family.Common.Crypto;

public static class SignedMessages
{
    public static string PublicKeys(Guid userId, int accountKeyVersion, ReadOnlySpan<byte> encryptionPublicKey, ReadOnlySpan<byte> signingPublicKey) =>
        string.Create(CultureInfo.InvariantCulture,
            $"fam/v1/sig/keys/{userId:D}/{accountKeyVersion}/{Convert.ToHexStringLower(encryptionPublicKey)}/{Convert.ToHexStringLower(signingPublicKey)}");

    public static string Grant(Guid vaultId, int vaultKeyVersion, Guid recipientUserId, ReadOnlySpan<byte> recipientEncryptionPublicKey, ReadOnlySpan<byte> sealedVaultKey) =>
        string.Create(CultureInfo.InvariantCulture,
            $"fam/v1/sig/grant/{vaultId:D}/{vaultKeyVersion}/{recipientUserId:D}/{Convert.ToHexStringLower(recipientEncryptionPublicKey)}/{Convert.ToHexStringLower(Blake2b256(sealedVaultKey))}");

    public static byte[] Blake2b256(ReadOnlySpan<byte> data) => HashAlgorithm.Blake2b_256.Hash(data);
}