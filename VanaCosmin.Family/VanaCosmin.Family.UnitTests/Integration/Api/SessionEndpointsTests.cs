using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class SessionEndpointsTests : IDisposable
{
    private const string Email = "ana@example.com";
    private const string WindowsFirefox = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0";
    private const string AndroidChrome = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    private async Task<byte[]> RegisterAsync(string email = Email)
    {
        var command = TestRegistration.Command(email: email);
        var register = await _factory.CreateHttpsClient().PostAsJsonAsync("/auth/register",
            new { email, loginPassword = command.LoginPassword, authKey = command.AuthKey, keyBundle = command.KeyBundle });
        Assert.AreEqual(HttpStatusCode.OK, register.StatusCode, await register.Content.ReadAsStringAsync());
        return command.AuthKey;
    }

    private async Task<HttpClient> SignInAsync(string deviceName, string userAgent, string email = Email)
    {
        var client = _factory.CreateHttpsClient();
        await SignInWithAsync(client, deviceName, userAgent, email);
        return client;
    }

    private static async Task<HttpResponseMessage> SignInWithAsync(HttpClient client, string deviceName, string userAgent, string email = Email)
    {
        client.DefaultRequestHeaders.Clear();
        client.DefaultRequestHeaders.Add("X-Requested-With", "XMLHttpRequest");
        client.DefaultRequestHeaders.UserAgent.ParseAdd(userAgent);
        var login = await client.PostAsJsonAsync("/auth/login", new { email, password = TestRegistration.LoginPassword, deviceName });
        Assert.AreEqual(HttpStatusCode.OK, login.StatusCode, await login.Content.ReadAsStringAsync());
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return login;
    }

    private static string SetCookie(HttpResponseMessage response, string name) =>
        response.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith(name + "=", StringComparison.Ordinal));

    private static async Task<List<JsonElement>> SessionsAsync(HttpClient client)
    {
        var response = await client.GetAsync("/account/sessions");
        Assert.AreEqual(HttpStatusCode.OK, response.StatusCode, await response.Content.ReadAsStringAsync());
        return [.. (await response.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray()];
    }

    private static Task<HttpResponseMessage> DeleteAsync(HttpClient client, string url, byte[]? authKey)
    {
        var request = new HttpRequestMessage(HttpMethod.Delete, url);
        if (authKey is not null)
            request.Headers.Add("X-Auth-Key", Convert.ToBase64String(authKey));
        return client.SendAsync(request);
    }

    private async Task<List<AuditLog>> AuditAsync(AuditAction action)
    {
        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        return await context.AuditLogs.AsNoTracking().Where(a => a.Action == action).ToListAsync();
    }

    [TestMethod]
    public async Task The_refresh_cookie_is_http_only_secure_same_site_strict_and_scoped_to_auth()
    {
        await RegisterAsync();
        var client = _factory.CreateHttpsClient();
        client.DefaultRequestHeaders.Add("X-Requested-With", "XMLHttpRequest");

        var login = await client.PostAsJsonAsync("/auth/login", new { email = Email, password = TestRegistration.LoginPassword, deviceName = "Laptop" });

        Assert.AreEqual(HttpStatusCode.OK, login.StatusCode, await login.Content.ReadAsStringAsync());
        var cookie = login.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("fv_refresh=", StringComparison.Ordinal));
        var attributes = cookie.Split(';').Skip(1).Select(a => a.Trim().ToLowerInvariant()).ToArray();
        CollectionAssert.Contains(attributes, "httponly");
        CollectionAssert.Contains(attributes, "secure");
        CollectionAssert.Contains(attributes, "samesite=strict");
        CollectionAssert.Contains(attributes, "path=/auth");
        Assert.IsFalse((await login.Content.ReadAsStringAsync()).Contains(cookie.Split(';')[0]["fv_refresh=".Length..], StringComparison.Ordinal),
            "the refresh token is only in the cookie, never in the body");
    }

    [TestMethod]
    public async Task Sessions_need_a_session()
    {
        var client = _factory.CreateHttpsClient();

        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.GetAsync("/account/sessions")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await client.DeleteAsync("/account/sessions?except=current")).StatusCode);
    }

    [TestMethod]
    public async Task Two_browsers_each_see_both_sessions_with_their_own_marked_current()
    {
        await RegisterAsync();
        await RegisterAsync("bob@example.com");
        var laptop = await SignInAsync("Laptop", WindowsFirefox);
        var phone = await SignInAsync("Phone", AndroidChrome);
        await SignInAsync("Bob's laptop", WindowsFirefox, "bob@example.com");

        var fromLaptop = await SessionsAsync(laptop);
        var fromPhone = await SessionsAsync(phone);

        Assert.HasCount(2, fromLaptop);
        Assert.HasCount(2, fromPhone);
        Assert.AreEqual("Laptop", fromLaptop[0].GetProperty("deviceName").GetString());
        Assert.IsTrue(fromLaptop[0].GetProperty("isCurrent").GetBoolean());
        Assert.IsFalse(fromLaptop[1].GetProperty("isCurrent").GetBoolean());
        Assert.AreEqual("Phone", fromPhone[0].GetProperty("deviceName").GetString());
        Assert.IsTrue(fromPhone[0].GetProperty("isCurrent").GetBoolean());

        var phoneSeenFromLaptop = fromLaptop[1];
        Assert.AreEqual("Chrome", phoneSeenFromLaptop.GetProperty("browser").GetString());
        Assert.AreEqual("Android", phoneSeenFromLaptop.GetProperty("operatingSystem").GetString());
        Assert.IsTrue(phoneSeenFromLaptop.GetProperty("isNewDevice").GetBoolean(), "the second device of the account is new");
        Assert.IsFalse(fromLaptop[0].GetProperty("isNewDevice").GetBoolean(), "the first sign-in isn't announced");
        Assert.IsFalse(phoneSeenFromLaptop.TryGetProperty("ipAddress", out _));
    }

    [TestMethod]
    public async Task The_summary_counts_the_sessions_and_flags_a_new_other_device()
    {
        await RegisterAsync();
        var laptop = await SignInAsync("Laptop", WindowsFirefox);
        var phone = await SignInAsync("Phone", AndroidChrome);

        var fromLaptop = await (await laptop.GetAsync("/account/sessions?summary=true")).Content.ReadFromJsonAsync<JsonElement>();
        var fromPhone = await (await phone.GetAsync("/account/sessions?summary=true")).Content.ReadFromJsonAsync<JsonElement>();

        Assert.AreEqual(2, fromLaptop.GetProperty("total").GetInt32());
        Assert.AreEqual(1, fromLaptop.GetProperty("others").GetInt32());
        Assert.IsTrue(fromLaptop.GetProperty("hasNewDevice").GetBoolean());
        Assert.IsFalse(fromPhone.GetProperty("hasNewDevice").GetBoolean(), "the new device is the phone itself");
    }

    [TestMethod]
    public async Task Signing_out_another_device_needs_the_auth_key()
    {
        await RegisterAsync();
        var laptop = await SignInAsync("Laptop", WindowsFirefox);
        await SignInAsync("Phone", AndroidChrome);
        var phoneId = (await SessionsAsync(laptop))[1].GetProperty("id").GetGuid();

        var without = await DeleteAsync(laptop, $"/account/sessions/{phoneId}", null);
        var wrong = await DeleteAsync(laptop, $"/account/sessions/{phoneId}", new byte[32]);
        var allWithout = await DeleteAsync(laptop, "/account/sessions?except=current", null);

        Assert.AreEqual(HttpStatusCode.Forbidden, without.StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, wrong.StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, allWithout.StatusCode);
        Assert.HasCount(2, await SessionsAsync(laptop));
    }

    [TestMethod]
    public async Task A_signed_out_device_gets_401_on_its_next_call_and_its_refresh_fails()
    {
        var authKey = await RegisterAsync();
        var laptop = await SignInAsync("Laptop", WindowsFirefox);
        var phone = await SignInAsync("Phone", AndroidChrome);
        Assert.AreEqual(HttpStatusCode.OK, (await phone.GetAsync("/account/keys")).StatusCode);
        var phoneId = (await SessionsAsync(laptop))[1].GetProperty("id").GetGuid();

        var revoke = await DeleteAsync(laptop, $"/account/sessions/{phoneId}", authKey);

        Assert.AreEqual(HttpStatusCode.NoContent, revoke.StatusCode, await revoke.Content.ReadAsStringAsync());
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await phone.GetAsync("/account/keys")).StatusCode, "the access token is refused at once");
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await phone.PostAsync("/auth/refresh", null)).StatusCode);
        Assert.AreEqual(HttpStatusCode.OK, (await laptop.GetAsync("/account/keys")).StatusCode, "this device stays signed in");
        Assert.HasCount(1, await SessionsAsync(laptop));

        var audit = (await AuditAsync(AuditAction.SessionRevoked)).Single();
        Assert.AreEqual(phoneId, audit.TargetId);
        Assert.AreEqual(AuditTargetType.Session, audit.TargetType);
        StringAssert.Contains(audit.Details, "Phone");
    }

    [TestMethod]
    public async Task The_current_session_unknown_ids_and_other_users_sessions_cant_be_revoked_by_id()
    {
        var authKey = await RegisterAsync();
        await RegisterAsync("bob@example.com");
        var laptop = await SignInAsync("Laptop", WindowsFirefox);
        var bob = await SignInAsync("Bob's laptop", WindowsFirefox, "bob@example.com");
        var currentId = (await SessionsAsync(laptop))[0].GetProperty("id").GetGuid();
        var bobsId = (await SessionsAsync(bob))[0].GetProperty("id").GetGuid();

        var current = await DeleteAsync(laptop, $"/account/sessions/{currentId}", authKey);
        var unknown = await DeleteAsync(laptop, $"/account/sessions/{Guid.NewGuid()}", authKey);
        var bobs = await DeleteAsync(laptop, $"/account/sessions/{bobsId}", authKey);

        Assert.AreEqual(HttpStatusCode.BadRequest, current.StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.AreEqual(HttpStatusCode.NotFound, bobs.StatusCode);
        Assert.AreEqual(HttpStatusCode.OK, (await bob.GetAsync("/account/keys")).StatusCode);
        Assert.IsEmpty(await AuditAsync(AuditAction.SessionRevoked));
    }

    [TestMethod]
    public async Task Signing_out_all_others_keeps_only_the_current_session()
    {
        var authKey = await RegisterAsync();
        await RegisterAsync("bob@example.com");
        var laptop = await SignInAsync("Laptop", WindowsFirefox);
        var phone = await SignInAsync("Phone", AndroidChrome);
        var tablet = await SignInAsync("Tablet", AndroidChrome);
        var bob = await SignInAsync("Bob's laptop", WindowsFirefox, "bob@example.com");

        var response = await DeleteAsync(laptop, "/account/sessions?except=current", authKey);

        Assert.AreEqual(HttpStatusCode.NoContent, response.StatusCode, await response.Content.ReadAsStringAsync());
        var remaining = await SessionsAsync(laptop);
        Assert.HasCount(1, remaining);
        Assert.IsTrue(remaining[0].GetProperty("isCurrent").GetBoolean());
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await phone.GetAsync("/account/keys")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await tablet.PostAsync("/auth/refresh", null)).StatusCode);
        Assert.AreEqual(HttpStatusCode.OK, (await bob.GetAsync("/account/keys")).StatusCode, "other users are untouched");
        Assert.HasCount(2, await AuditAsync(AuditAction.SessionRevoked));
    }

    [TestMethod]
    public async Task Deleting_every_session_without_except_current_is_refused()
    {
        var authKey = await RegisterAsync();
        var laptop = await SignInAsync("Laptop", WindowsFirefox);
        await SignInAsync("Phone", AndroidChrome);

        var none = await DeleteAsync(laptop, "/account/sessions", authKey);
        var other = await DeleteAsync(laptop, "/account/sessions?except=all", authKey);

        Assert.AreEqual(HttpStatusCode.BadRequest, none.StatusCode);
        Assert.AreEqual(HttpStatusCode.BadRequest, other.StatusCode);
        Assert.HasCount(2, await SessionsAsync(laptop));
    }

    [TestMethod]
    public async Task An_access_token_stops_working_once_its_session_signed_out()
    {
        await RegisterAsync();
        var laptop = await SignInAsync("Laptop", WindowsFirefox);
        Assert.AreEqual(HttpStatusCode.OK, (await laptop.GetAsync("/account/keys")).StatusCode);

        Assert.AreEqual(HttpStatusCode.NoContent, (await laptop.PostAsync("/auth/logout", null)).StatusCode);

        Assert.AreEqual(HttpStatusCode.Unauthorized, (await laptop.GetAsync("/account/keys")).StatusCode);
    }

    [TestMethod]
    public async Task Signing_out_with_an_already_replaced_token_ends_the_session()
    {
        await RegisterAsync();
        var laptop = _factory.CreateHttpsClient();
        var login = await SignInWithAsync(laptop, "Laptop", WindowsFirefox);
        var replaced = SetCookie(login, "fv_refresh").Split(';')[0];
        Assert.AreEqual(HttpStatusCode.OK, (await laptop.PostAsync("/auth/refresh", null)).StatusCode);
        Assert.AreEqual(HttpStatusCode.OK, (await laptop.GetAsync("/account/keys")).StatusCode);
        var signOut = new HttpRequestMessage(HttpMethod.Post, "/auth/logout");
        signOut.Headers.Add("X-Requested-With", "XMLHttpRequest");
        signOut.Headers.Add("Cookie", replaced);

        var response = await _factory.CreateHttpsClient().SendAsync(signOut);

        Assert.AreEqual(HttpStatusCode.NoContent, response.StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await laptop.GetAsync("/account/keys")).StatusCode);
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await laptop.PostAsync("/auth/refresh", null)).StatusCode);
        Assert.HasCount(1, await AuditAsync(AuditAction.SignedOut));
    }

    [TestMethod]
    public async Task Another_browser_of_the_same_kind_is_a_new_device()
    {
        await RegisterAsync();
        await SignInAsync("Firefox on Windows", WindowsFirefox);

        await SignInAsync("Firefox on Windows", WindowsFirefox);

        Assert.HasCount(1, await AuditAsync(AuditAction.NewDeviceLogin));
        Assert.AreEqual(1, _factory.SentEmailCount);
    }

    [TestMethod]
    public async Task The_same_browser_stays_known_whatever_it_calls_itself()
    {
        await RegisterAsync();
        var browser = _factory.CreateHttpsClient();
        await SignInWithAsync(browser, "Firefox on Windows", WindowsFirefox);
        Assert.AreEqual(HttpStatusCode.NoContent, (await browser.PostAsync("/auth/logout", null)).StatusCode);

        await SignInWithAsync(browser, "Chrome on Android", AndroidChrome);

        Assert.IsEmpty(await AuditAsync(AuditAction.NewDeviceLogin));
        Assert.AreEqual(0, _factory.SentEmailCount);
    }

    [TestMethod]
    public async Task People_sharing_a_browser_are_each_known_in_it()
    {
        await RegisterAsync();
        await RegisterAsync("bob@example.com");
        var shared = _factory.CreateHttpsClient();
        await SignInWithAsync(shared, "Laptop", WindowsFirefox);
        await SignInWithAsync(shared, "Laptop", WindowsFirefox, "bob@example.com");

        await SignInWithAsync(shared, "Laptop", WindowsFirefox);
        await SignInWithAsync(shared, "Laptop", WindowsFirefox, "bob@example.com");

        Assert.IsEmpty(await AuditAsync(AuditAction.NewDeviceLogin));
    }

    [TestMethod]
    public async Task A_device_that_was_signed_out_from_another_one_is_new_again()
    {
        var authKey = await RegisterAsync();
        var laptop = await SignInAsync("Laptop", WindowsFirefox);
        var phone = await SignInAsync("Phone", AndroidChrome);
        Assert.HasCount(1, await AuditAsync(AuditAction.NewDeviceLogin));
        var phoneId = (await SessionsAsync(laptop))[1].GetProperty("id").GetGuid();
        Assert.AreEqual(HttpStatusCode.NoContent, (await DeleteAsync(laptop, $"/account/sessions/{phoneId}", authKey)).StatusCode);

        await SignInWithAsync(phone, "Phone", AndroidChrome);

        Assert.HasCount(2, await AuditAsync(AuditAction.NewDeviceLogin));
    }

    [TestMethod]
    public async Task Signing_out_all_others_makes_them_new_again_but_not_this_device()
    {
        var authKey = await RegisterAsync();
        var laptop = await SignInAsync("Laptop", WindowsFirefox);
        var phone = await SignInAsync("Phone", AndroidChrome);
        Assert.AreEqual(HttpStatusCode.NoContent, (await phone.PostAsync("/auth/logout", null)).StatusCode);
        Assert.AreEqual(HttpStatusCode.NoContent, (await DeleteAsync(laptop, "/account/sessions?except=current", authKey)).StatusCode);

        await SignInWithAsync(laptop, "Laptop", WindowsFirefox);
        Assert.HasCount(1, await AuditAsync(AuditAction.NewDeviceLogin), "only the phone's first sign-in");
        await SignInWithAsync(phone, "Phone", AndroidChrome);

        Assert.HasCount(2, await AuditAsync(AuditAction.NewDeviceLogin));
    }

    [TestMethod]
    public async Task The_device_cookie_is_only_set_by_a_successful_sign_in_and_only_readable_by_the_server()
    {
        await RegisterAsync();
        var browser = _factory.CreateHttpsClient();
        var failed = await browser.PostAsJsonAsync("/auth/login", new { email = Email, password = "not the password", deviceName = "Laptop" });

        var login = await SignInWithAsync(browser, "Laptop", WindowsFirefox);

        Assert.IsFalse(failed.Headers.Contains("Set-Cookie"));
        var attributes = SetCookie(login, "fv_device").Split(';').Skip(1).Select(a => a.Trim().ToLowerInvariant()).ToArray();
        CollectionAssert.Contains(attributes, "httponly");
        CollectionAssert.Contains(attributes, "secure");
        CollectionAssert.Contains(attributes, "samesite=strict");
        CollectionAssert.Contains(attributes, "path=/auth");
        Assert.IsTrue(attributes.Any(a => a.StartsWith("expires=", StringComparison.Ordinal)));
        Assert.IsFalse((await login.Content.ReadAsStringAsync()).Contains("device", StringComparison.OrdinalIgnoreCase));
    }

    [TestMethod]
    public async Task A_device_code_in_the_request_body_is_ignored()
    {
        await RegisterAsync();
        var browser = _factory.CreateHttpsClient();
        var code = SetCookie(await SignInWithAsync(browser, "Laptop", WindowsFirefox), "fv_device").Split(';')[0]["fv_device=".Length..];

        var login = await _factory.CreateHttpsClient().PostAsJsonAsync("/auth/login",
            new { email = Email, password = TestRegistration.LoginPassword, deviceName = "Laptop", deviceToken = code });

        Assert.AreEqual(HttpStatusCode.OK, login.StatusCode);
        Assert.HasCount(1, await AuditAsync(AuditAction.NewDeviceLogin));
    }
}