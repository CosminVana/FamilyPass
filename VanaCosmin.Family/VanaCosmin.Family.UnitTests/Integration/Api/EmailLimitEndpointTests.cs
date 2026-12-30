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
public sealed class EmailLimitEndpointTests : IDisposable
{
    private readonly ApiFactory _factory = new ApiFactory().WithSetting("RateLimitConfig:AuthPerIpPerMinute", "1000");
    private readonly UserRegistrationCommand _account = TestRegistration.Command(email: "eve@example.com");

    public void Dispose() => _factory.Dispose();

    private async Task<HttpClient> SignInAsync(UserRegistrationCommand account)
    {
        var client = _factory.CreateHttpsClient();
        await client.PostAsJsonAsync("/auth/register",
            new { email = account.Email, loginPassword = account.LoginPassword, authKey = account.AuthKey, keyBundle = account.KeyBundle });
        var login = await client.PostAsJsonAsync("/auth/login", new { email = account.Email, password = account.LoginPassword });
        await UseTokenAsync(client, login);
        await UseTokenAsync(client, await client.PostAsJsonAsync("/auth/step-up", new { password = account.LoginPassword }));
        client.DefaultRequestHeaders.Add("X-Auth-Key", Convert.ToBase64String(account.AuthKey));
        return client;
    }

    private static async Task UseTokenAsync(HttpClient client, HttpResponseMessage response) =>
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
            (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString());

    private static Task<HttpResponseMessage> ChangeEmailAsync(HttpClient client, int i) =>
        client.PostAsJsonAsync("/account/email-change", new { newEmail = $"stranger{i}@example.com" });

    [TestMethod]
    public async Task One_account_can_ask_for_five_email_changes_an_hour()
    {
        var client = await SignInAsync(_account);

        var responses = new List<HttpResponseMessage>();
        for (var i = 0; i < 7; i++)
            responses.Add(await ChangeEmailAsync(client, i));

        Assert.AreEqual(5, responses.Count(r => r.StatusCode == HttpStatusCode.Accepted));
        Assert.AreEqual(HttpStatusCode.TooManyRequests, responses[5].StatusCode);
        Assert.IsTrue(int.Parse(responses[5].Headers.GetValues("Retry-After").Single()) is > 0 and <= 3600);
        Assert.AreEqual(5, _factory.SentEmails.Count(m => m.To.StartsWith("stranger", StringComparison.Ordinal)));

        var other = await SignInAsync(TestRegistration.Command(email: "ana@example.com"));
        Assert.AreEqual(HttpStatusCode.Accepted, (await ChangeEmailAsync(other, 99)).StatusCode);
    }

    [TestMethod]
    public async Task Inviting_and_cancelling_again_and_again_is_limited()
    {
        _factory.WithSetting("EmailLimitsConfig:InvitationsPerUserPerHour", "3");
        var client = await SignInAsync(_account);
        Guid vaultId, inviteeId;
        using (var scope = _factory.Services.CreateScope())
        {
            var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            inviteeId = context.AddUser("bob@example.com");
            context.AddUserKeys(inviteeId);
            vaultId = context.AddVault(_account.KeyBundle.UserId).Id;
        }

        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 4; i++)
        {
            var invite = await client.PostAsJsonAsync($"/vaults/{vaultId}/members", new
            {
                userId = inviteeId,
                permission = "View",
                encryptedRoster = CryptoBlobFactory.Create(256),
                rosterVersion = 2 + (2 * i),
            });
            statuses.Add(invite.StatusCode);
            var cancel = new HttpRequestMessage(HttpMethod.Delete, $"/vaults/{vaultId}/members/{inviteeId}")
            {
                Content = JsonContent.Create(new { encryptedRoster = CryptoBlobFactory.Create(256), rosterVersion = 3 + (2 * i) }),
            };
            await client.SendAsync(cancel);
        }

        Assert.AreEqual(HttpStatusCode.TooManyRequests, statuses[3], string.Join(", ", statuses));
        Assert.AreEqual(3, _factory.SentEmails.Count(m => m.To == "bob@example.com"));
    }

    [TestMethod]
    public async Task The_daily_limit_holds_back_email_changes_but_not_password_resets()
    {
        _factory.WithSetting("EmailLimitsConfig:DailyLimit", "2");
        _factory.WithSetting("EmailLimitsConfig:AlertAddress", "operator@example.com");
        var client = await SignInAsync(_account);

        var first = await ChangeEmailAsync(client, 1);
        var second = await ChangeEmailAsync(client, 2);
        await client.PostAsJsonAsync("/auth/forgot-password", new { email = _account.Email });

        Assert.AreEqual(HttpStatusCode.Accepted, first.StatusCode);
        Assert.AreEqual(HttpStatusCode.TooManyRequests, second.StatusCode);
        Assert.AreEqual(1, _factory.SentEmails.Count(m => m.To == "operator@example.com"));
        Assert.IsTrue(_factory.SentEmails.Any(m => m.To == _account.Email && m.Subject.Contains("Reset", StringComparison.Ordinal)));
    }
}
