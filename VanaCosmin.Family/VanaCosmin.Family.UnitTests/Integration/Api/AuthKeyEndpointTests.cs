using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using VanaCosmin.Family.Application.Authentication.Commands.UserRegistration;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class AuthKeyEndpointTests : IDisposable
{
    private readonly ApiFactory _factory = new ApiFactory().WithSetting("Serilog:MinimumLevel:Default", "Verbose");
    private HttpClient _client = null!;
    private UserRegistrationCommand _account = null!;

    public void Dispose() => _factory.Dispose();

    private async Task SignInAsync()
    {
        _client = _factory.CreateHttpsClient();
        _account = TestRegistration.Command();
        await _client.PostAsJsonAsync("/auth/register",
            new { email = _account.Email, loginPassword = _account.LoginPassword, authKey = _account.AuthKey, keyBundle = _account.KeyBundle });
        var login = await _client.PostAsJsonAsync("/auth/login", new { email = _account.Email, password = _account.LoginPassword, deviceName = "Laptop" });
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString();
        _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
    }

    private Task<HttpResponseMessage> ChangeAsync(string? authKeyHeader, string path = "/test-endpoints/change")
    {
        var request = new HttpRequestMessage(HttpMethod.Post, path);
        if (authKeyHeader is not null)
            request.Headers.TryAddWithoutValidation("X-Auth-Key", authKeyHeader);
        return _client.SendAsync(request);
    }

    private async Task<List<AuditLog>> FailuresAsync()
    {
        using var scope = _factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().AuditLogs
            .AsNoTracking().Where(a => a.Action == AuditAction.AuthKeyFailed).ToListAsync();
    }

    [TestMethod]
    public async Task A_change_with_the_right_key_succeeds()
    {
        await SignInAsync();

        var response = await ChangeAsync(Convert.ToBase64String(_account.AuthKey));

        Assert.AreEqual(HttpStatusCode.OK, response.StatusCode, await response.Content.ReadAsStringAsync());
        Assert.IsEmpty(await FailuresAsync());
        Assert.AreEqual(0, _factory.SentEmailCount);
    }

    [TestMethod]
    public async Task A_change_without_the_key_is_forbidden_with_the_auth_key_error()
    {
        await SignInAsync();

        var response = await ChangeAsync(null);

        Assert.AreEqual(HttpStatusCode.Forbidden, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.IsFalse(body.GetProperty("isValid").GetBoolean());
        Assert.IsTrue(body.GetProperty("errors").TryGetProperty("AuthKey", out _));
        Assert.HasCount(1, await FailuresAsync());
    }

    [TestMethod]
    public async Task A_change_with_a_wrong_key_is_forbidden_audited_and_emailed_once()
    {
        await SignInAsync();
        var wrong = Convert.ToBase64String(new byte[32]);

        var first = await ChangeAsync(wrong);
        var second = await ChangeAsync(wrong);

        Assert.AreEqual(HttpStatusCode.Forbidden, first.StatusCode);
        Assert.AreEqual(HttpStatusCode.Forbidden, second.StatusCode);
        Assert.HasCount(2, await FailuresAsync());
        Assert.AreEqual(1, _factory.SentEmailCount, "at most one email per hour");
        var email = File.ReadAllText(Directory.GetFiles(_factory.PickupDirectory, "*.eml").Single());
        StringAssert.Contains(email, "Blocked change to your account");
        StringAssert.Contains(email, _account.Email);
    }

    [TestMethod]
    public async Task A_malformed_key_counts_as_missing()
    {
        await SignInAsync();

        var response = await ChangeAsync("definitely not base64");

        Assert.AreEqual(HttpStatusCode.Forbidden, response.StatusCode);
        StringAssert.Contains((await FailuresAsync()).Single().Details, "\"reason\":\"Missing\"");
    }

    [TestMethod]
    public async Task Exempt_commands_work_without_the_key()
    {
        await SignInAsync();

        var response = await ChangeAsync(null, "/test-endpoints/change-exempt");

        Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
        Assert.IsEmpty(await FailuresAsync());
    }

    [TestMethod]
    public async Task The_allow_listed_auth_endpoints_work_without_the_key()
    {
        var client = _factory.CreateHttpsClient();
        var account = TestRegistration.Command();

        var register = await client.PostAsJsonAsync("/auth/register",
            new { email = account.Email, loginPassword = account.LoginPassword, authKey = account.AuthKey, keyBundle = account.KeyBundle });
        var login = await client.PostAsJsonAsync("/auth/login", new { email = account.Email, password = account.LoginPassword });
        using var logout = new HttpRequestMessage(HttpMethod.Post, "/auth/logout");
        logout.Headers.Add("X-Requested-With", "XMLHttpRequest");
        var logoutResponse = await client.SendAsync(logout);

        Assert.AreEqual(HttpStatusCode.OK, register.StatusCode);
        Assert.AreEqual(HttpStatusCode.OK, login.StatusCode);
        Assert.AreEqual(HttpStatusCode.NoContent, logoutResponse.StatusCode);
        Assert.IsEmpty(await FailuresAsync());
    }

    [TestMethod]
    public async Task Reads_do_not_need_the_key()
    {
        await SignInAsync();

        Assert.AreEqual(HttpStatusCode.OK, (await _client.GetAsync("/account/keys")).StatusCode);
        Assert.AreEqual(HttpStatusCode.OK, (await _client.GetAsync("/vaults")).StatusCode);
    }

    [TestMethod]
    public async Task Without_a_session_the_change_is_unauthorized_not_forbidden()
    {
        var response = await _factory.CreateHttpsClient().PostAsync("/test-endpoints/change", null);

        Assert.AreEqual(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [TestMethod]
    public async Task The_auth_key_header_never_reaches_the_logs()
    {
        await SignInAsync();
        var key = Convert.ToBase64String(_account.AuthKey);
        var wrong = Convert.ToBase64String(new byte[32].Select((_, i) => (byte)(i + 7)).ToArray());

        await ChangeAsync(key);
        await ChangeAsync(wrong);

        var logged = _factory.Logs.Everything();
        StringAssert.Contains(logged, "/test-endpoints/change", "the requests themselves are logged");
        Assert.IsFalse(logged.Contains(key), "the correct auth key was logged");
        Assert.IsFalse(logged.Contains(wrong), "a wrong auth key was logged");
    }
}