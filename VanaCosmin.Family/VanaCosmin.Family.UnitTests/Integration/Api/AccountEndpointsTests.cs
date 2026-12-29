using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using VanaCosmin.Family.Application.Authentication.Commands.UserRegistration;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class AccountEndpointsTests : IDisposable
{
    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    private async Task<(HttpClient Client, UserRegistrationCommand Command)> RegisterAndSignInAsync(string email)
    {
        var client = _factory.CreateHttpsClient();
        var command = TestRegistration.Command(email: email);
        var register = await client.PostAsJsonAsync("/auth/register",
            new { email = command.Email, loginPassword = command.LoginPassword, authKey = command.AuthKey, keyBundle = command.KeyBundle });
        Assert.AreEqual(HttpStatusCode.OK, register.StatusCode, await register.Content.ReadAsStringAsync());

        var login = await client.PostAsJsonAsync("/auth/login", new { email, password = command.LoginPassword, deviceName = "Laptop" });
        Assert.AreEqual(HttpStatusCode.OK, login.StatusCode, await login.Content.ReadAsStringAsync());
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return (client, command);
    }

    [TestMethod]
    public async Task Keys_and_vaults_need_a_session()
    {
        var client = _factory.CreateHttpsClient();

        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.GetAsync("/account/keys")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.GetAsync("/vaults")).StatusCode);
    }

    [TestMethod]
    public async Task Keys_are_the_callers_own_and_hide_the_auth_key_hash()
    {
        var (client, command) = await RegisterAndSignInAsync("ana@example.com");
        await RegisterAndSignInAsync("bob@example.com");

        var response = await client.GetAsync("/account/keys");

        Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.AreEqual(command.KeyBundle.UserId, json.GetProperty("userId").GetGuid());
        Assert.AreEqual("Argon2id", json.GetProperty("kdfAlgorithm").GetString());
        Assert.AreEqual(command.KeyBundle.KdfMemoryKiB, json.GetProperty("kdfMemoryKiB").GetInt32());
        Assert.AreEqual(Convert.ToBase64String(command.KeyBundle.EncryptedAccountKey), json.GetProperty("encryptedAccountKey").GetString());
        Assert.AreEqual(Convert.ToBase64String(command.KeyBundle.KdfSalt), json.GetProperty("kdfSalt").GetString());
        Assert.IsFalse(json.TryGetProperty("accountKeyAuthHash", out _));
    }

    [TestMethod]
    public async Task The_database_never_holds_the_account_key_as_the_client_sent_it()
    {
        var (_, command) = await RegisterAndSignInAsync("ana@example.com");

        using var scope = _factory.Services.CreateScope();
        var stored = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().UserKeys.Single().EncryptedAccountKey;

        Assert.AreEqual(-1, stored.AsSpan().IndexOf(command.KeyBundle.EncryptedAccountKey.AsSpan(1, 16)));
    }

    [TestMethod]
    public async Task Vaults_list_only_the_callers_memberships()
    {
        var (client, command) = await RegisterAndSignInAsync("ana@example.com");
        var (_, bob) = await RegisterAndSignInAsync("bob@example.com");

        var response = await client.GetAsync("/vaults");

        Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
        var vaults = (await response.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray().ToList();
        var vault = vaults.Single();
        Assert.AreEqual(command.KeyBundle.PersonalVault.Id, vault.GetProperty("id").GetGuid());
        Assert.AreNotEqual(bob.KeyBundle.PersonalVault.Id, vault.GetProperty("id").GetGuid());
        Assert.AreEqual("Personal", vault.GetProperty("type").GetString());
        var membership = vault.GetProperty("membership");
        Assert.AreEqual("Manage", membership.GetProperty("permission").GetString());
        Assert.AreEqual("Active", membership.GetProperty("status").GetString());
        Assert.AreEqual("AccountKey", membership.GetProperty("wrapType").GetString());
        Assert.AreEqual(Convert.ToBase64String(command.KeyBundle.PersonalVault.EncryptedVaultKey), membership.GetProperty("encryptedVaultKey").GetString());
    }

    [TestMethod]
    public async Task Preferences_need_a_session()
    {
        var client = _factory.CreateHttpsClient();

        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.GetAsync("/account/preferences")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized,
            (await client.PutAsJsonAsync("/account/preferences", new { autoLockMinutes = 5, clipboardClearSeconds = 30 })).StatusCode);
    }

    [TestMethod]
    public async Task Preferences_default_to_15_minutes_and_30_seconds()
    {
        var (client, _) = await RegisterAndSignInAsync("ana@example.com");

        var json = await (await client.GetAsync("/account/preferences")).Content.ReadFromJsonAsync<JsonElement>();

        Assert.AreEqual(15, json.GetProperty("autoLockMinutes").GetInt32());
        Assert.AreEqual(30, json.GetProperty("clipboardClearSeconds").GetInt32());
    }

    private static HttpRequestMessage SavePreferences(int autoLockMinutes, int clipboardClearSeconds, byte[]? authKey)
    {
        var request = new HttpRequestMessage(HttpMethod.Put, "/account/preferences")
        {
            Content = JsonContent.Create(new { autoLockMinutes, clipboardClearSeconds }),
        };
        if (authKey is not null)
            request.Headers.Add("X-Auth-Key", Convert.ToBase64String(authKey));
        return request;
    }

    [TestMethod]
    public async Task Saving_preferences_needs_the_auth_key()
    {
        var (client, command) = await RegisterAndSignInAsync("ana@example.com");

        var without = await client.SendAsync(SavePreferences(1, 5, null));
        var wrong = await client.SendAsync(SavePreferences(1, 5, new byte[32]));
        var read = await (await client.GetAsync("/account/preferences")).Content.ReadFromJsonAsync<JsonElement>();

        Assert.AreEqual(HttpStatusCode.Forbidden, without.StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, wrong.StatusCode);
        Assert.AreEqual(15, read.GetProperty("autoLockMinutes").GetInt32(), "nothing was saved");

        var saved = await client.SendAsync(SavePreferences(1, 5, command.AuthKey));

        Assert.AreEqual(HttpStatusCode.OK, saved.StatusCode, await saved.Content.ReadAsStringAsync());
        var json = await (await client.GetAsync("/account/preferences")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.AreEqual(1, json.GetProperty("autoLockMinutes").GetInt32());
        Assert.AreEqual(5, json.GetProperty("clipboardClearSeconds").GetInt32());
    }

    [TestMethod]
    public async Task Preferences_outside_the_ranges_are_rejected_with_400()
    {
        var (client, command) = await RegisterAndSignInAsync("ana@example.com");

        var response = await client.SendAsync(SavePreferences(241, 4, command.AuthKey));

        Assert.AreEqual(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        StringAssert.Contains(body, "Preferences.AutoLockMinutes");
        StringAssert.Contains(body, "Preferences.ClipboardClearSeconds");
    }

    [TestMethod]
    public async Task Key_and_vault_responses_are_never_logged()
    {
        var (client, command) = await RegisterAndSignInAsync("ana@example.com");

        await client.GetAsync("/account/keys");
        await client.GetAsync("/vaults");

        var logged = _factory.Logs.Everything();
        Assert.IsFalse(logged.Contains(Convert.ToBase64String(command.KeyBundle.EncryptedAccountKey)));
        Assert.IsFalse(logged.Contains(Convert.ToBase64String(command.KeyBundle.PersonalVault.EncryptedVaultKey)));
    }
}