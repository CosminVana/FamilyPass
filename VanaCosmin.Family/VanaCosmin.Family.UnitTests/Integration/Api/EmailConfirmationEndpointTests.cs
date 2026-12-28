using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Json;
using System.Web;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class EmailConfirmationEndpointTests : IDisposable
{
    private const string Email = TestRegistration.Email;

    private readonly ApiFactory _factory = new ApiFactory().WithSetting("RegistrationConfig:AutoConfirmEmail", "false");

    public void Dispose() => _factory.Dispose();

    private async Task RegisterAsync(HttpClient client)
    {
        var command = TestRegistration.Command();
        var register = await client.PostAsJsonAsync("/auth/register",
            new { email = Email, loginPassword = command.LoginPassword, authKey = command.AuthKey, keyBundle = command.KeyBundle });
        Assert.AreEqual(HttpStatusCode.OK, register.StatusCode, await register.Content.ReadAsStringAsync());
    }

    private static Task<HttpResponseMessage> LoginAsync(HttpClient client) =>
        client.PostAsJsonAsync("/auth/login", new { email = Email, password = TestRegistration.LoginPassword });

    private static (Guid UserId, string Token) LinkValues(Uri link)
    {
        var query = HttpUtility.ParseQueryString(link.Query);
        return (Guid.Parse(query["userId"]!), query["token"]!);
    }

    private async Task<bool> IsConfirmedAsync()
    {
        using var scope = _factory.Services.CreateScope();
        return (await scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().Users.SingleAsync()).EmailConfirmed;
    }

    [TestMethod]
    public async Task A_new_account_cannot_sign_in_until_the_emailed_link_was_opened()
    {
        var client = _factory.CreateHttpsClient();
        await RegisterAsync(client);

        var blocked = await LoginAsync(client);

        Assert.AreEqual(HttpStatusCode.BadRequest, blocked.StatusCode);
        StringAssert.Contains(await blocked.Content.ReadAsStringAsync(), "EmailNotConfirmed");
        var email = _factory.SentEmails.Single();
        Assert.AreEqual(Email, email.To);
        Assert.AreEqual("/confirm-email", email.Link().AbsolutePath);

        var (userId, token) = LinkValues(email.Link());
        var confirm = await client.PostAsJsonAsync("/auth/confirm-email", new { userId, token });

        Assert.AreEqual(HttpStatusCode.NoContent, confirm.StatusCode, await confirm.Content.ReadAsStringAsync());
        Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(client)).StatusCode);
    }

    [TestMethod]
    public async Task Opening_the_link_twice_succeeds_both_times()
    {
        var client = _factory.CreateHttpsClient();
        await RegisterAsync(client);
        var (userId, token) = LinkValues(_factory.SentEmails.Single().Link());

        var first = await client.PostAsJsonAsync("/auth/confirm-email", new { userId, token });
        var second = await client.PostAsJsonAsync("/auth/confirm-email", new { userId, token });

        Assert.AreEqual(HttpStatusCode.NoContent, first.StatusCode);
        Assert.AreEqual(HttpStatusCode.NoContent, second.StatusCode);
    }

    [TestMethod]
    public async Task A_bad_token_is_a_400_with_a_generic_message_and_confirms_nothing()
    {
        var client = _factory.CreateHttpsClient();
        await RegisterAsync(client);
        var (userId, _) = LinkValues(_factory.SentEmails.Single().Link());

        var response = await client.PostAsJsonAsync("/auth/confirm-email", new { userId, token = "garbage" });

        Assert.AreEqual(HttpStatusCode.BadRequest, response.StatusCode);
        StringAssert.Contains(await response.Content.ReadAsStringAsync(), "not valid or has expired");
        Assert.IsFalse(await IsConfirmedAsync());
    }

    [TestMethod]
    public async Task Resend_always_answers_202_and_only_sends_for_an_unconfirmed_account()
    {
        var client = _factory.CreateHttpsClient();
        await RegisterAsync(client);

        var unknown = await client.PostAsJsonAsync("/auth/confirm-email/resend", new { email = "nobody@example.com" });
        Assert.AreEqual(HttpStatusCode.Accepted, unknown.StatusCode);
        Assert.AreEqual(1, _factory.SentEmails.Count, "nothing is sent for an unknown address");

        var known = await client.PostAsJsonAsync("/auth/confirm-email/resend", new { email = Email });
        Assert.AreEqual(HttpStatusCode.Accepted, known.StatusCode);
        Assert.AreEqual(await unknown.Content.ReadAsStringAsync(), await known.Content.ReadAsStringAsync());
        Assert.AreEqual(2, _factory.SentEmails.Count);

        var (userId, token) = LinkValues(_factory.SentEmails.Last().Link());
        Assert.AreEqual(HttpStatusCode.NoContent, (await client.PostAsJsonAsync("/auth/confirm-email", new { userId, token })).StatusCode);
    }

    [TestMethod]
    public async Task Resend_is_rejected_when_repeated_within_the_interval_for_the_same_email()
    {
        var client = _factory.CreateHttpsClient();

        var first = await client.PostAsJsonAsync("/auth/confirm-email/resend", new { email = Email });
        var second = await client.PostAsJsonAsync("/auth/confirm-email/resend", new { email = Email });
        var otherAddress = await client.PostAsJsonAsync("/auth/confirm-email/resend", new { email = "bo@example.com" });

        Assert.AreEqual(HttpStatusCode.Accepted, first.StatusCode);
        Assert.AreEqual(HttpStatusCode.TooManyRequests, second.StatusCode);
        Assert.IsTrue(second.Headers.Contains("Retry-After"));
        Assert.AreEqual(HttpStatusCode.Accepted, otherAddress.StatusCode);
    }

    [TestMethod]
    public async Task Confirmation_is_audited_without_an_auth_key()
    {
        var client = _factory.CreateHttpsClient();
        await RegisterAsync(client);
        var (userId, token) = LinkValues(_factory.SentEmails.Single().Link());

        await client.PostAsJsonAsync("/auth/confirm-email", new { userId, token });

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        Assert.AreEqual(1, await db.AuditLogs.CountAsync(a => a.Action == AuditAction.EmailConfirmed && a.ActorUserId == userId));
    }
}