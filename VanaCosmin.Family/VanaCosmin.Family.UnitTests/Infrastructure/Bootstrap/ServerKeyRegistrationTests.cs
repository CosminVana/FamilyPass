using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.Bootstrap;
using VanaCosmin.Family.Infrastructure.Services.ServerKey;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Infrastructure.Bootstrap;

[TestClass]
public class ServerKeyRegistrationTests
{
    private const string VaultUri = "https://my-vault.vault.azure.net/";

    private static IServerKeyProvider Resolve(ServerKeyConfig config)
    {
        var services = new ServiceCollection();
        services.RegisterServerKey(config);
        return services.BuildServiceProvider().GetRequiredService<IServerKeyProvider>();
    }

    [TestMethod]
    public async Task Without_a_key_vault_the_key_comes_from_the_configuration()
    {
        var config = TestConfigs.ServerKey();

        var provider = Resolve(config);

        Assert.IsInstanceOfType<ConfigurationServerKeyProvider>(provider);
        CollectionAssert.AreEqual(Convert.FromBase64String(config.Key), await provider.GetKeyAsync(CancellationToken.None));
    }

    [TestMethod]
    public void A_configured_key_vault_wins_over_a_configured_key()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["ServerKeyConfig:KeyVaultUri"] = VaultUri })
            .AddInMemoryCollection(new Dictionary<string, string?> { ["ServerKeyConfig:Key"] = TestConfigs.ServerKey().Key })
            .Build();

        Assert.IsInstanceOfType<KeyVaultServerKeyProvider>(Resolve(new ServerKeyConfig(configuration)));
    }

    [TestMethod]
    [DataRow("")]
    [DataRow("not base64!")]
    [DataRow("dG9vIHNob3J0")]
    public void A_missing_or_malformed_key_fails_at_registration(string key) =>
        Assert.ThrowsExactly<InvalidOperationException>(() => Resolve(new ServerKeyConfig { Key = key }));

    [TestMethod]
    public void A_key_that_is_too_long_fails_at_registration() =>
        Assert.ThrowsExactly<InvalidOperationException>(() => Resolve(new ServerKeyConfig { Key = Convert.ToBase64String(new byte[33]) }));

    [TestMethod]
    [DataRow("my-vault")]
    [DataRow("http://my-vault.vault.azure.net/")]
    public void A_malformed_key_vault_address_fails_instead_of_using_the_configured_key(string uri)
    {
        var config = TestConfigs.ServerKey();
        config.KeyVaultUri = uri;

        Assert.ThrowsExactly<InvalidOperationException>(() => Resolve(config));
    }

    [TestMethod]
    public void A_key_vault_needs_a_secret_name() =>
        Assert.ThrowsExactly<InvalidOperationException>(() => Resolve(new ServerKeyConfig { KeyVaultUri = VaultUri, KeyVaultSecretName = "" }));
}