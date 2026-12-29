using NSec.Cryptography;
using System.Security.Cryptography;
using System.Text;
using VanaCosmin.Family.Application.Authentication.Commands.UserRegistration;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public static class TestRegistration
{
    public const string Email = "ana@example.com";
    public const string LoginPassword = "a long and unique passphrase";

    public static UserRegistrationCommand Command(string email = Email, string loginPassword = LoginPassword, Guid? userId = null, Guid? vaultId = null) => new()
    {
        Email = email,
        LoginPassword = loginPassword,
        AuthKey = RandomNumberGenerator.GetBytes(32),
        KeyBundle = Bundle(userId ?? Guid.NewGuid(), vaultId ?? Guid.NewGuid()),
    };

    public static KeyBundleDto Bundle(Guid userId, Guid vaultId)
    {
        using var signingKey = Key.Create(SignatureAlgorithm.Ed25519);
        var signingPublicKey = signingKey.PublicKey.Export(KeyBlobFormat.RawPublicKey);
        var encryptionPublicKey = RandomNumberGenerator.GetBytes(32);

        return new KeyBundleDto
        {
            UserId = userId,
            KdfSalt = RandomNumberGenerator.GetBytes(16),
            KdfMemoryKiB = 64 * 1024,
            KdfIterations = 3,
            EncryptedAccountKey = CryptoBlobFactory.WrappedKey(),
            PublicEncryptionKey = encryptionPublicKey,
            PublicSigningKey = signingPublicKey,
            PublicKeySignature = Sign(signingKey, SignedMessages.PublicKeys(userId, 1, encryptionPublicKey, signingPublicKey)),
            EncryptedPrivateEncryptionKey = CryptoBlobFactory.WrappedKey(),
            EncryptedPrivateSigningKey = CryptoBlobFactory.WrappedKey(),
            EncryptedContacts = CryptoBlobFactory.Create(256),
            PersonalVault = new PersonalVaultDto
            {
                Id = vaultId,
                EncryptedMetadata = CryptoBlobFactory.Create(256),
                EncryptedRoster = CryptoBlobFactory.Create(256),
                EncryptedVaultKey = CryptoBlobFactory.WrappedKey(),
            },
        };
    }

    private static byte[] Sign(Key key, string message) =>
        SignatureAlgorithm.Ed25519.Sign(key, Encoding.UTF8.GetBytes(message));
}