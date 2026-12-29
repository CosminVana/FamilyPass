using Azure;
using Azure.Security.KeyVault.Secrets;
using NSubstitute;
using NSubstitute.ClearExtensions;
using NSubstitute.ExceptionExtensions;
using System.Security.Cryptography;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.Services.ServerKey;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Infrastructure.Services.ServerKey;

[TestClass]
public class KeyVaultServerKeyProviderTests
{
    private const string SecretName = "the-key";

    private readonly SecretClient _client = Substitute.For<SecretClient>();
    private readonly byte[] _key = RandomNumberGenerator.GetBytes(ServerKeyConfig.KeyLength);

    private KeyVaultServerKeyProvider Provider()
    {
        var config = TestConfigs.ServerKey();
        config.KeyVaultUri = "https://my-vault.vault.azure.net/";
        config.KeyVaultSecretName = SecretName;
        return new KeyVaultServerKeyProvider(_client, config);
    }

    private void Returns(string value) =>
        _client.GetSecretAsync(SecretName, cancellationToken: Arg.Any<CancellationToken>())
            .Returns(Response.FromValue(new KeyVaultSecret(SecretName, value), Substitute.For<Response>()));

    private int Requests => _client.ReceivedCalls().Count(c => c.GetMethodInfo().Name == nameof(SecretClient.GetSecretAsync));

    [TestMethod]
    public async Task The_key_is_read_once_and_reused()
    {
        Returns(Convert.ToBase64String(_key));
        using var provider = Provider();

        var keys = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => provider.GetKeyAsync(CancellationToken.None)));

        foreach (var key in keys)
            CollectionAssert.AreEqual(_key, key);
        Assert.AreEqual(1, Requests);
    }

    [TestMethod]
    public async Task A_vault_that_cannot_be_read_fails_and_is_asked_again()
    {
        _client.GetSecretAsync(SecretName, cancellationToken: Arg.Any<CancellationToken>()).ThrowsAsync(new RequestFailedException(403, "Forbidden"));
        using var provider = Provider();

        await Assert.ThrowsExactlyAsync<RequestFailedException>(() => provider.GetKeyAsync(CancellationToken.None));

        _client.ClearSubstitute();
        Returns(Convert.ToBase64String(_key));
        CollectionAssert.AreEqual(_key, await provider.GetKeyAsync(CancellationToken.None));
    }

    [TestMethod]
    public async Task A_malformed_secret_is_refused_without_showing_it()
    {
        Returns("not-a-key");
        using var provider = Provider();

        var exception = await Assert.ThrowsExactlyAsync<InvalidOperationException>(() => provider.GetKeyAsync(CancellationToken.None));

        StringAssert.Contains(exception.Message, SecretName);
        Assert.IsFalse(exception.Message.Contains("not-a-key"));
    }
}