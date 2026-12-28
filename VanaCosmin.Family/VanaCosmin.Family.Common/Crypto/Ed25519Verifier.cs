using NSec.Cryptography;
using System.Text;

namespace VanaCosmin.Family.Common.Crypto;

public static class Ed25519Verifier
{
    public const int PublicKeyLength = 32;
    public const int SignatureLength = 64;

    public static bool Verify(ReadOnlySpan<byte> publicKey, string message, ReadOnlySpan<byte> signature) =>
        Verify(publicKey, Encoding.UTF8.GetBytes(message), signature);

    public static bool Verify(ReadOnlySpan<byte> publicKey, ReadOnlySpan<byte> message, ReadOnlySpan<byte> signature)
    {
        if (publicKey.Length != PublicKeyLength || signature.Length != SignatureLength) return false;
        if (!PublicKey.TryImport(SignatureAlgorithm.Ed25519, publicKey, KeyBlobFormat.RawPublicKey, out var key) || key is null) return false;
        return SignatureAlgorithm.Ed25519.Verify(key, message, signature);
    }
}