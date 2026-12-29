using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using VanaCosmin.Family.Application.Account.Commands.UpdateContacts;
using VanaCosmin.Family.Application.Authentication.Commands.UserRegistration;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class UserAndContactsEndpointsTests : IDisposable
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

    private static HttpRequestMessage WithAuthKey(HttpMethod method, string url, object body, byte[]? authKey)
    {
        var json = JsonSerializer.Serialize(body, JsonSerializerOptions.Web);
        var request = new HttpRequestMessage(method, url) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        if (authKey is not null)
            request.Headers.Add("X-Auth-Key", Convert.ToBase64String(authKey));
        return request;
    }

    private async Task<List<AuditLog>> AuditAsync(AuditAction action)
    {
        using var scope = _factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().AuditLogs
            .AsNoTracking().Where(a => a.Action == action).ToListAsync();
    }

    private static async Task<string> RowVersionAsync(HttpClient client) =>
        (await (await client.GetAsync("/account/keys")).Content.ReadFromJsonAsync<JsonElement>()).GetProperty("rowVersion").GetString()!;

    [TestMethod]
    public async Task The_endpoints_need_a_session()
    {
        var client = _factory.CreateHttpsClient();

        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.GetAsync("/users/lookup?email=bob@example.com")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.GetAsync($"/users/{Guid.NewGuid()}/keys")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.PutAsJsonAsync("/account/contacts", new { })).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.PostAsJsonAsync("/account/activity", new { })).StatusCode);
    }

    [TestMethod]
    public async Task Lookup_returns_the_public_keys_of_the_exact_email_and_404_otherwise()
    {
        var (ana, _) = await RegisterAndSignInAsync("ana@example.com");
        var (_, bob) = await RegisterAndSignInAsync("bob@example.com");

        var found = await ana.GetAsync("/users/lookup?email=BOB@example.com");
        var missing = await ana.GetAsync("/users/lookup?email=bo@example.com");

        Assert.AreEqual(HttpStatusCode.OK, found.StatusCode);
        var json = await found.Content.ReadFromJsonAsync<JsonElement>();
        Assert.AreEqual(bob.KeyBundle.UserId, json.GetProperty("userId").GetGuid());
        Assert.AreEqual(Convert.ToBase64String(bob.KeyBundle.PublicEncryptionKey), json.GetProperty("publicEncryptionKey").GetString());
        Assert.AreEqual(Convert.ToBase64String(bob.KeyBundle.PublicSigningKey), json.GetProperty("publicSigningKey").GetString());
        Assert.AreEqual(Convert.ToBase64String(bob.KeyBundle.PublicKeySignature), json.GetProperty("publicKeySignature").GetString());
        Assert.AreEqual(1, json.GetProperty("accountKeyVersion").GetInt32());
        Assert.IsFalse(json.TryGetProperty("encryptedAccountKey", out _), "public values only");
        Assert.IsFalse(json.TryGetProperty("encryptedContacts", out _), "public values only");
        Assert.AreEqual(HttpStatusCode.NotFound, missing.StatusCode);
        Assert.HasCount(2, await AuditAsync(AuditAction.UserLookup));
    }

    [TestMethod]
    public async Task Lookup_without_a_valid_email_is_400()
    {
        var (ana, _) = await RegisterAndSignInAsync("ana@example.com");

        Assert.AreEqual(HttpStatusCode.BadRequest, (await ana.GetAsync("/users/lookup")).StatusCode);
        Assert.AreEqual(HttpStatusCode.BadRequest, (await ana.GetAsync("/users/lookup?email=bob")).StatusCode);
    }

    [TestMethod]
    public async Task Lookup_is_rate_limited_per_user()
    {
        _factory.WithSetting("RateLimitConfig:LookupPerUserPerMinute", "2");
        var (ana, _) = await RegisterAndSignInAsync("ana@example.com");
        var (bob, _) = await RegisterAndSignInAsync("bob@example.com");

        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 3; i++)
            statuses.Add((await ana.GetAsync($"/users/lookup?email=user{i}@example.com")).StatusCode);
        var bobsLookup = await bob.GetAsync("/users/lookup?email=ana@example.com");

        CollectionAssert.AreEqual(new[] { HttpStatusCode.NotFound, HttpStatusCode.NotFound, HttpStatusCode.TooManyRequests }, statuses);
        Assert.AreEqual(HttpStatusCode.OK, bobsLookup.StatusCode, "another user has their own limit");
        Assert.HasCount(3, await AuditAsync(AuditAction.UserLookup), "the refused lookup never ran");
    }

    [TestMethod]
    public async Task Keys_by_id_are_served_for_the_caller_and_404_for_unrelated_users()
    {
        var (ana, command) = await RegisterAndSignInAsync("ana@example.com");
        var (_, bob) = await RegisterAndSignInAsync("bob@example.com");

        var own = await ana.GetAsync($"/users/{command.KeyBundle.UserId}/keys");
        var other = await ana.GetAsync($"/users/{bob.KeyBundle.UserId}/keys");
        var unknown = await ana.GetAsync($"/users/{Guid.NewGuid()}/keys");

        Assert.AreEqual(HttpStatusCode.OK, own.StatusCode);
        Assert.AreEqual(command.KeyBundle.UserId, (await own.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("userId").GetGuid());
        Assert.AreEqual(HttpStatusCode.NotFound, other.StatusCode, "no shared vault");
        Assert.AreEqual(HttpStatusCode.NotFound, unknown.StatusCode);
    }

    [TestMethod]
    public async Task Saving_contacts_needs_the_auth_key()
    {
        var (ana, command) = await RegisterAndSignInAsync("ana@example.com");
        var body = new { encryptedContacts = CryptoBlobFactory.Create(256), expectedRowVersion = await RowVersionAsync(ana) };

        var without = await ana.SendAsync(WithAuthKey(HttpMethod.Put, "/account/contacts", body, null));
        var wrong = await ana.SendAsync(WithAuthKey(HttpMethod.Put, "/account/contacts", body, new byte[32]));

        Assert.AreEqual(HttpStatusCode.Forbidden, without.StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, wrong.StatusCode);
        var keys = await (await ana.GetAsync("/account/keys")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.AreEqual(
            Convert.ToBase64String(command.KeyBundle.EncryptedContacts),
            keys.GetProperty("encryptedContacts").GetString(),
            "nothing was saved");

        var saved = await ana.SendAsync(WithAuthKey(HttpMethod.Put, "/account/contacts", body, command.AuthKey));

        Assert.AreEqual(HttpStatusCode.OK, saved.StatusCode, await saved.Content.ReadAsStringAsync());
        var result = await saved.Content.ReadFromJsonAsync<JsonElement>();
        Assert.AreEqual(Convert.ToBase64String(body.encryptedContacts), result.GetProperty("encryptedContacts").GetString());
        keys = await (await ana.GetAsync("/account/keys")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.AreEqual(Convert.ToBase64String(body.encryptedContacts), keys.GetProperty("encryptedContacts").GetString());
        Assert.AreEqual(result.GetProperty("rowVersion").GetString(), keys.GetProperty("rowVersion").GetString());
    }

    [TestMethod]
    public async Task A_stale_row_version_is_409_with_the_current_contacts()
    {
        var (ana, command) = await RegisterAndSignInAsync("ana@example.com");
        var start = await RowVersionAsync(ana);
        var first = CryptoBlobFactory.Create(64);
        var firstSave = await ana.SendAsync(WithAuthKey(HttpMethod.Put, "/account/contacts",
            new { encryptedContacts = first, expectedRowVersion = start }, command.AuthKey));
        Assert.AreEqual(HttpStatusCode.OK, firstSave.StatusCode);

        var stale = await ana.SendAsync(WithAuthKey(HttpMethod.Put, "/account/contacts",
            new { encryptedContacts = CryptoBlobFactory.Create(64), expectedRowVersion = start }, command.AuthKey));

        Assert.AreEqual(HttpStatusCode.Conflict, stale.StatusCode);
        var json = await stale.Content.ReadFromJsonAsync<JsonElement>();
        Assert.IsTrue(json.GetProperty("errors").TryGetProperty("Conflict", out _));
        Assert.AreEqual(Convert.ToBase64String(first), json.GetProperty("result").GetProperty("encryptedContacts").GetString());
        Assert.AreEqual(await RowVersionAsync(ana), json.GetProperty("result").GetProperty("rowVersion").GetString());
    }

    [TestMethod]
    public async Task Contacts_above_256_KiB_are_refused()
    {
        var (ana, command) = await RegisterAndSignInAsync("ana@example.com");
        var rowVersion = await RowVersionAsync(ana);

        var tooLarge = await ana.SendAsync(WithAuthKey(HttpMethod.Put, "/account/contacts",
            new { encryptedContacts = CryptoBlobFactory.OfTotalLength(UpdateContactsCommand.MaxEncryptedContactsLength + 1), expectedRowVersion = rowVersion },
            command.AuthKey));
        var largest = await ana.SendAsync(WithAuthKey(HttpMethod.Put, "/account/contacts",
            new { encryptedContacts = CryptoBlobFactory.OfTotalLength(UpdateContactsCommand.MaxEncryptedContactsLength), expectedRowVersion = rowVersion },
            command.AuthKey));
        var huge = await ana.SendAsync(WithAuthKey(HttpMethod.Put, "/account/contacts",
            new { encryptedContacts = CryptoBlobFactory.OfTotalLength(UpdateContactsCommand.MaxRequestBytes), expectedRowVersion = rowVersion },
            command.AuthKey));

        Assert.AreEqual(HttpStatusCode.BadRequest, tooLarge.StatusCode);
        Assert.AreEqual(HttpStatusCode.OK, largest.StatusCode, "the largest blob fits the endpoint's request limit");
        Assert.AreEqual(HttpStatusCode.RequestEntityTooLarge, huge.StatusCode);
    }

    [TestMethod]
    public async Task Reporting_a_fingerprint_mismatch_is_audited_and_needs_the_auth_key()
    {
        var (ana, command) = await RegisterAndSignInAsync("ana@example.com");
        var (_, bob) = await RegisterAndSignInAsync("bob@example.com");
        var body = new { action = "fingerprintMismatch", targetUserId = bob.KeyBundle.UserId };

        var without = await ana.SendAsync(WithAuthKey(HttpMethod.Post, "/account/activity", body, null));
        var reported = await ana.SendAsync(WithAuthKey(HttpMethod.Post, "/account/activity", body, command.AuthKey));

        Assert.AreEqual(HttpStatusCode.Forbidden, without.StatusCode);
        Assert.AreEqual(HttpStatusCode.NoContent, reported.StatusCode, await reported.Content.ReadAsStringAsync());
        var entry = (await AuditAsync(AuditAction.FingerprintMismatch)).Single();
        Assert.AreEqual(command.KeyBundle.UserId, entry.ActorUserId);
        Assert.AreEqual(bob.KeyBundle.UserId, entry.TargetId);
    }

    [TestMethod]
    [DataRow("signedIn")]
    [DataRow("export")]
    [DataRow("")]
    public async Task Activity_outside_the_allow_list_is_400_and_not_audited(string action)
    {
        var (ana, command) = await RegisterAndSignInAsync("ana@example.com");
        var before = await AuditCountAsync();

        var response = await ana.SendAsync(WithAuthKey(HttpMethod.Post, "/account/activity",
            new { action, targetUserId = Guid.NewGuid() }, command.AuthKey));

        Assert.AreEqual(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.AreEqual(before, await AuditCountAsync());
    }

    private async Task<int> AuditCountAsync()
    {
        using var scope = _factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().AuditLogs.CountAsync();
    }
}