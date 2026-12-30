using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using VanaCosmin.Family.Application.Authentication.Commands.UserRegistration;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class AccountDiscoveryTests : IDisposable
{
    private const string Existing = "ana@example.com";
    private const string Unknown = "nobody@example.com";
    private const string Attacker = "eve@example.com";
    private const string WrongPassword = "not the right password";

    private readonly ApiFactory _factory = new ApiFactory()
        .WithSetting("RateLimitConfig:AuthPerIpPerMinute", "1000")
        .WithSetting("RateLimitConfig:AuthPerEmailPerMinute", "1000");

    public void Dispose() => _factory.Dispose();

    private static async Task<string> AnswerAsync(HttpResponseMessage response) =>
        $"{(int)response.StatusCode} {await response.Content.ReadAsStringAsync()}";

    private static async Task<string> RegisterAsync(HttpClient client, UserRegistrationCommand command) =>
        await AnswerAsync(await client.PostAsJsonAsync("/auth/register",
            new { email = command.Email, loginPassword = command.LoginPassword, authKey = command.AuthKey, keyBundle = command.KeyBundle }));

    private static async Task<string> LoginAsync(HttpClient client, string email, string password) =>
        await AnswerAsync(await client.PostAsJsonAsync("/auth/login", new { email, password }));

    private static async Task SignInAsync(HttpClient client, UserRegistrationCommand account)
    {
        var login = await client.PostAsJsonAsync("/auth/login", new { email = account.Email, password = account.LoginPassword });
        UseToken(client, await login.Content.ReadFromJsonAsync<JsonElement>());
        var stepUp = await client.PostAsJsonAsync("/auth/step-up", new { password = account.LoginPassword });
        UseToken(client, await stepUp.Content.ReadFromJsonAsync<JsonElement>());
        client.DefaultRequestHeaders.Add("X-Auth-Key", Convert.ToBase64String(account.AuthKey));
    }

    private static void UseToken(HttpClient client, JsonElement body) =>
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", body.GetProperty("accessToken").GetString());

    [TestMethod]
    public async Task Registering_with_a_used_id_answers_the_same_for_every_email()
    {
        var client = _factory.CreateHttpsClient();
        var attacker = TestRegistration.Command(email: Attacker);
        await RegisterAsync(client, attacker);
        await RegisterAsync(client, TestRegistration.Command(email: Existing));

        var existing = await RegisterAsync(client, TestRegistration.Command(email: Existing, userId: attacker.KeyBundle.UserId));
        var unknown = await RegisterAsync(client, TestRegistration.Command(email: Unknown, userId: attacker.KeyBundle.UserId));

        Assert.AreEqual(existing, unknown);
        StringAssert.StartsWith(existing, "400");
    }

    private void ForgetEverythingInMemory() => ((MemoryCache)_factory.Services.GetRequiredService<IMemoryCache>()).Clear();

    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public async Task The_ids_of_a_registration_do_not_show_later_whether_it_created_an_account(bool afterRestart)
    {
        var client = _factory.CreateHttpsClient();
        await RegisterAsync(client, TestRegistration.Command(email: Existing));
        List<string> answers = [];

        foreach (var target in new[] { Existing, Unknown })
        {
            var probe = TestRegistration.Command(email: target);
            await RegisterAsync(client, probe);
            if (afterRestart)
                ForgetEverythingInMemory();
            answers.Add(await RegisterAsync(client, TestRegistration.Command(email: $"user-{target}", userId: probe.KeyBundle.UserId)));
            answers.Add(await RegisterAsync(client, TestRegistration.Command(email: $"vault-{target}", vaultId: probe.KeyBundle.PersonalVault.Id)));
        }

        Assert.AreEqual(answers[0], answers[2]);
        Assert.AreEqual(answers[1], answers[3]);
    }

    [TestMethod]
    public async Task The_vault_id_of_a_registration_can_not_be_probed_by_creating_a_vault()
    {
        var client = _factory.CreateHttpsClient();
        await RegisterAsync(client, TestRegistration.Command(email: Existing));
        var attacker = TestRegistration.Command(email: Attacker);
        await RegisterAsync(client, attacker);
        await SignInAsync(client, attacker);
        List<HttpStatusCode> answers = [];

        foreach (var target in new[] { Existing, Unknown })
        {
            var probe = TestRegistration.Command(email: target);
            await RegisterAsync(client, probe);
            answers.Add((await client.PostAsJsonAsync("/vaults", new
            {
                id = probe.KeyBundle.PersonalVault.Id,
                type = "Shared",
                encryptedMetadata = CryptoBlobFactory.Create(256),
                encryptedRoster = CryptoBlobFactory.Create(256),
                rosterVersion = 1,
                ownVaultKey = CryptoBlobFactory.WrappedKey(),
            })).StatusCode);
        }

        Assert.AreEqual(answers[0], answers[1]);
    }

    [TestMethod]
    public async Task A_lockout_looks_like_a_wrong_password()
    {
        var client = _factory.CreateHttpsClient();
        var account = TestRegistration.Command(email: Existing);
        await RegisterAsync(client, account);

        var wrong = await LoginAsync(client, Existing, WrongPassword);

        for (var attempt = 2; attempt <= 6; attempt++)
        {
            Assert.AreEqual(wrong, await LoginAsync(client, Unknown, WrongPassword), $"unknown email, attempt {attempt}");
            Assert.AreEqual(wrong, await LoginAsync(client, Existing, WrongPassword), $"existing email, attempt {attempt}");
        }

        Assert.AreEqual(wrong, await LoginAsync(client, Existing, account.LoginPassword), "the account is locked");
    }

    [TestMethod]
    public async Task Signing_in_after_registering_an_email_does_not_show_whether_it_was_free()
    {
        _factory.WithSetting("RegistrationConfig:AutoConfirmEmail", "false");
        var client = _factory.CreateHttpsClient();
        await RegisterAsync(client, TestRegistration.Command(email: Unknown));

        var free = await LoginAsync(client, Unknown, TestRegistration.LoginPassword);

        Assert.AreEqual(await LoginAsync(client, "someone.else@example.com", TestRegistration.LoginPassword), free);
    }

    [TestMethod]
    public async Task Changing_the_email_does_not_show_whether_an_address_has_an_account()
    {
        var client = _factory.CreateHttpsClient();
        await RegisterAsync(client, TestRegistration.Command(email: Existing));
        var attacker = TestRegistration.Command(email: Attacker);
        await RegisterAsync(client, attacker);
        await SignInAsync(client, attacker);
        List<string> requested = [];
        List<string> confirmed = [];

        foreach (var target in new[] { Existing, Unknown })
        {
            requested.Add((await AnswerAsync(await client.PostAsJsonAsync("/account/email-change", new { newEmail = target }))).Replace(target, "target"));
            confirmed.Add(await AnswerAsync(await client.PostAsJsonAsync("/account/email-change/confirm", new { email = target, token = "guess" })));
        }

        Assert.AreEqual(requested[1], requested[0]);
        StringAssert.StartsWith(requested[0], "202");
        Assert.AreEqual(confirmed[1], confirmed[0]);
        Assert.AreEqual(1, _factory.SentEmails.Count(m => m.To == Existing));
        Assert.AreEqual(1, _factory.SentEmails.Count(m => m.To == Unknown));
        Assert.AreEqual(2, _factory.SentEmails.Count(m => m.To == Attacker));
    }
}