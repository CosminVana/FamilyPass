using System.Text;
using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.UnitTests.Common.Crypto;

[TestClass]
public class CryptoBlobTests
{
    private static byte[] Blob(int length, byte version = CryptoBlob.CurrentVersion)
    {
        var blob = new byte[length];
        if (length > 0) blob[0] = version;
        return blob;
    }

    [TestMethod]
    public void Constants_match_security_md()
    {
        Assert.AreEqual(73, CryptoBlob.WrappedKeyLength);
        Assert.AreEqual(100, CryptoBlob.SealedVaultKeyLength);
        Assert.AreEqual(41, CryptoBlob.MinLength);
    }

    [TestMethod]
    public void WrappedKey_requires_version_and_exact_length()
    {
        Assert.IsTrue(CryptoBlob.IsValidWrappedKey(Blob(73)));
        Assert.IsFalse(CryptoBlob.IsValidWrappedKey(Blob(72)));
        Assert.IsFalse(CryptoBlob.IsValidWrappedKey(Blob(74)));
        Assert.IsFalse(CryptoBlob.IsValidWrappedKey(Blob(73, version: 2)));
        Assert.IsFalse(CryptoBlob.IsValidWrappedKey([]));
    }

    [TestMethod]
    public void SealedVaultKey_requires_exact_length()
    {
        Assert.IsTrue(CryptoBlob.IsValidSealedVaultKey(new byte[100]));
        Assert.IsFalse(CryptoBlob.IsValidSealedVaultKey(new byte[99]));
        Assert.IsFalse(CryptoBlob.IsValidSealedVaultKey(new byte[101]));
    }

    [TestMethod]
    public void Payload_requires_version_minimum_and_maximum_length()
    {
        Assert.IsTrue(CryptoBlob.IsValidPayload(Blob(CryptoBlob.MinLength)));
        Assert.IsTrue(CryptoBlob.IsValidPayload(Blob(CryptoBlob.DefaultMaxPayloadLength)));
        Assert.IsFalse(CryptoBlob.IsValidPayload(Blob(CryptoBlob.MinLength - 1)));
        Assert.IsFalse(CryptoBlob.IsValidPayload(Blob(CryptoBlob.DefaultMaxPayloadLength + 1)));
        Assert.IsFalse(CryptoBlob.IsValidPayload(Blob(100, version: 0)));
        Assert.IsTrue(CryptoBlob.IsValidPayload(Blob(1000), maxLength: 1000));
        Assert.IsFalse(CryptoBlob.IsValidPayload(Blob(1001), maxLength: 1000));
    }
}

[TestClass]
public class Rfc4122Tests
{
    private static readonly Guid Vector = Guid.Parse("00112233-4455-6677-8899-aabbccddeeff");
    private const string VectorHex = "00112233445566778899aabbccddeeff";

    [TestMethod]
    public void ToBytes_uses_big_endian_order_matching_the_front_end()
    {
        Assert.AreEqual(VectorHex, Convert.ToHexStringLower(Rfc4122.ToBytes(Vector)));
    }

    [TestMethod]
    public void ToBytes_differs_from_dotnet_ToByteArray()
    {
        CollectionAssert.AreNotEqual(Vector.ToByteArray(), Rfc4122.ToBytes(Vector));
    }

    [TestMethod]
    public void FromBytes_round_trips_and_validates_length()
    {
        Assert.AreEqual(Vector, Rfc4122.FromBytes(Rfc4122.ToBytes(Vector)));
        Assert.ThrowsExactly<ArgumentException>(() => Rfc4122.FromBytes(new byte[15]));
    }

    [TestMethod]
    public void ReadUInt32BigEndian_reads_key_versions()
    {
        Assert.AreEqual(0x01020304u, Rfc4122.ReadUInt32BigEndian([1, 2, 3, 4]));
    }
}

[TestClass]
public class Ed25519VerifierTests
{
    private const string PublicKey = "03a107bff3ce10be1d70dd18e74bc09967e4d6309ba50d5f1ddc8664125531b8";
    private const string Message = "fam/v1/sig/keys/00112233-4455-6677-8899-aabbccddeeff/1/aa/bb";
    private const string Signature =
        "dcba2d101b1051d37d824c99f4650f55e3938ad5b3ad301aef04a6c76224f9a68065b11485f311d1b197c1592e36012fbf7dc126b9569404fb84f58be0d15508";

    private static byte[] Hex(string hex) => Convert.FromHexString(hex);

    [TestMethod]
    public void Verifies_a_signature_produced_by_the_front_end()
    {
        Assert.IsTrue(Ed25519Verifier.Verify(Hex(PublicKey), Message, Hex(Signature)));
        Assert.IsTrue(Ed25519Verifier.Verify(Hex(PublicKey), Encoding.UTF8.GetBytes(Message), Hex(Signature)));
    }

    [TestMethod]
    public void Rejects_a_different_message_or_a_tampered_signature()
    {
        Assert.IsFalse(Ed25519Verifier.Verify(Hex(PublicKey), Message + "x", Hex(Signature)));
        var tampered = Hex(Signature);
        tampered[0] ^= 1;
        Assert.IsFalse(Ed25519Verifier.Verify(Hex(PublicKey), Message, tampered));
    }

    [TestMethod]
    public void Rejects_wrong_key_and_wrong_lengths_without_throwing()
    {
        var otherKey = Hex(PublicKey);
        otherKey[5] ^= 1;
        Assert.IsFalse(Ed25519Verifier.Verify(otherKey, Message, Hex(Signature)));
        Assert.IsFalse(Ed25519Verifier.Verify(new byte[31], Message, Hex(Signature)));
        Assert.IsFalse(Ed25519Verifier.Verify(Hex(PublicKey), Message, new byte[63]));
    }
}
[TestClass]
public class SignedMessagesTests
{
    [TestMethod]
    public void Blake2b256_matches_libsodium()
    {
        Assert.AreEqual("11c0e79b71c3976ccd0c02d1310e2516c08edc9d8b6f57ccd680d63a4d8e72da",
            Convert.ToHexStringLower(SignedMessages.Blake2b256([1, 2, 3])));
    }

    [TestMethod]
    public void Grant_is_built_like_the_client_builds_it()
    {
        var vaultId = Guid.Parse("00112233-4455-6677-8899-AABBCCDDEEFF");
        var recipient = Guid.Parse("FFEEDDCC-BBAA-9988-7766-554433221100");

        var message = SignedMessages.Grant(vaultId, 5, recipient, [0xAB, 0xCD], [1, 2, 3]);

        Assert.AreEqual("fam/v1/sig/grant/00112233-4455-6677-8899-aabbccddeeff/5/ffeeddcc-bbaa-9988-7766-554433221100/abcd/" +
            "11c0e79b71c3976ccd0c02d1310e2516c08edc9d8b6f57ccd680d63a4d8e72da", message);
    }
}