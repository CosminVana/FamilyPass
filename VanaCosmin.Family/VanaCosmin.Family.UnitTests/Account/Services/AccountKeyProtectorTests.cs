using System.Security.Cryptography;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.Services.ServerKey;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Account.Services;

[TestClass]
public class AccountKeyProtectorTests
{
    private readonly Guid _user = Guid.NewGuid();
    private readonly byte[] _wrapped = CryptoBlobFactory.WrappedKey();

    private static AccountKeyProtector WithKey(byte fill)
    {
        var key = new byte[ServerKeyConfig.KeyLength];
        Array.Fill(key, fill);
        return new AccountKeyProtector(new ConfigurationServerKeyProvider(new ServerKeyConfig { Key = Convert.ToBase64String(key) }));
    }

    private Task<byte[]> ProtectAsync(byte fill = 1) => WithKey(fill).ProtectAsync(_user, _wrapped, CancellationToken.None);

    [TestMethod]
    public async Task The_stored_value_opens_with_the_same_key_and_user()
    {
        var stored = await ProtectAsync();

        Assert.HasCount(AccountKeyProtector.ProtectedLength, stored);
        CollectionAssert.AreEqual(_wrapped, await WithKey(1).UnprotectAsync(_user, stored, CancellationToken.None));
    }

    [TestMethod]
    public async Task The_stored_value_does_not_contain_the_wrapped_key()
    {
        var stored = await ProtectAsync();

        Assert.AreEqual(-1, stored.AsSpan().IndexOf(_wrapped.AsSpan(1, 16)));
        CollectionAssert.AreNotEqual(stored, await ProtectAsync(), "every value has its own nonce");
    }

    [TestMethod]
    public async Task Another_server_key_does_not_open_it()
    {
        var stored = await ProtectAsync();

        await Assert.ThrowsAsync<CryptographicException>(() => WithKey(2).UnprotectAsync(_user, stored, CancellationToken.None));
    }

    [TestMethod]
    public async Task A_value_moved_to_another_user_does_not_open()
    {
        var stored = await ProtectAsync();

        await Assert.ThrowsAsync<CryptographicException>(() => WithKey(1).UnprotectAsync(Guid.NewGuid(), stored, CancellationToken.None));
    }

    [TestMethod]
    [DataRow(0)]
    [DataRow(1)]
    [DataRow(40)]
    [DataRow(101)]
    public async Task A_changed_value_does_not_open(int index)
    {
        var stored = await ProtectAsync();
        stored[index] ^= 1;

        await Assert.ThrowsAsync<CryptographicException>(() => WithKey(1).UnprotectAsync(_user, stored, CancellationToken.None));
    }

    [TestMethod]
    public async Task An_unprotected_value_is_refused_in_both_directions()
    {
        await Assert.ThrowsAsync<CryptographicException>(() => WithKey(1).UnprotectAsync(_user, _wrapped, CancellationToken.None));
        await Assert.ThrowsAsync<ArgumentException>(() => WithKey(1).ProtectAsync(_user, new byte[10], CancellationToken.None));
    }
}