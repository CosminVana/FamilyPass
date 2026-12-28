using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.Services;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Infrastructure.Services;

[TestClass]
public class Argon2PasswordHasherTests
{
    private sealed class User;

    private static readonly User AnyUser = new();
    private static readonly PasswordHashingConfig Fast = UserManagerFactory.FastHashing;

    private static Argon2PasswordHasher<User> Hasher(PasswordHashingConfig? config = null) => new(config ?? Fast);

    [TestMethod]
    public void Hash_round_trips_and_encodes_its_parameters()
    {
        var hasher = Hasher();

        var hash = hasher.HashPassword(AnyUser, "correct horse battery staple");

        StringAssert.StartsWith(hash, $"$argon2id$v=19$m={Fast.MemoryKiB},t={Fast.Iterations},p=1$");
        Assert.AreEqual(PasswordVerificationResult.Success, hasher.VerifyHashedPassword(AnyUser, hash, "correct horse battery staple"));
    }

    [TestMethod]
    public void Same_password_gets_a_different_salt_each_time()
    {
        var hasher = Hasher();

        Assert.AreNotEqual(hasher.HashPassword(AnyUser, "same password!"), hasher.HashPassword(AnyUser, "same password!"));
    }

    [TestMethod]
    public void Wrong_password_fails()
    {
        var hasher = Hasher();
        var hash = hasher.HashPassword(AnyUser, "correct horse battery staple");

        Assert.AreEqual(PasswordVerificationResult.Failed, hasher.VerifyHashedPassword(AnyUser, hash, "correct horse battery stapler"));
    }

    [TestMethod]
    public void Hash_below_the_current_cost_needs_a_rehash()
    {
        var hash = Hasher().HashPassword(AnyUser, "correct horse battery staple");
        var stronger = Hasher(new PasswordHashingConfig { MemoryKiB = Fast.MemoryKiB, Iterations = Fast.Iterations + 1 });

        Assert.AreEqual(PasswordVerificationResult.SuccessRehashNeeded, stronger.VerifyHashedPassword(AnyUser, hash, "correct horse battery staple"));
        Assert.AreEqual(PasswordVerificationResult.Failed, stronger.VerifyHashedPassword(AnyUser, hash, "wrong"));
    }

    [TestMethod]
    public void Legacy_pbkdf2_hash_verifies_and_needs_a_rehash()
    {
        var legacy = new PasswordHasher<User>().HashPassword(AnyUser, "old dev password");
        var hasher = Hasher();

        Assert.AreEqual(PasswordVerificationResult.SuccessRehashNeeded, hasher.VerifyHashedPassword(AnyUser, legacy, "old dev password"));
        Assert.AreEqual(PasswordVerificationResult.Failed, hasher.VerifyHashedPassword(AnyUser, legacy, "wrong"));
    }

    [TestMethod]
    [DataRow("$argon2id$v=19$m=19456,t=2,p=1$bm90LWJhc2U2NA")]
    [DataRow("$argon2id$v=16$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaGhhc2g")]
    [DataRow("$argon2id$v=19$m=999999999,t=2,p=1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaGhhc2g")]
    [DataRow("not a hash at all")]
    public void Malformed_hashes_fail(string stored)
    {
        Assert.AreEqual(PasswordVerificationResult.Failed, Hasher().VerifyHashedPassword(AnyUser, stored, "anything"));
    }

    [TestMethod]
    public void Refuses_to_hash_with_parameters_below_the_minimum()
    {
        var weak = Hasher(new PasswordHashingConfig { MemoryKiB = 8 * 1024, Iterations = 1 });

        Assert.ThrowsExactly<InvalidOperationException>(() => weak.HashPassword(AnyUser, "whatever password"));
    }
}