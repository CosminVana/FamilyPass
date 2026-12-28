using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using VanaCosmin.Family.Application.Authentication.Commands.UserRegistration;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class StepUpEndpointTests : IDisposable
{
    private readonly ApiFactory _factory = new();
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
        UseToken(await TokenOf(login));
    }

    private static async Task<string> TokenOf(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString()!;

    private void UseToken(string token) =>
        _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

    private Task<HttpResponseMessage> StepUpAsync(string password) =>
        _client.PostAsJsonAsync("/auth/step-up", new { password });

    private Task<HttpResponseMessage> SensitiveChangeAsync(bool withAuthKey = true)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/test-endpoints/change-step-up");
        if (withAuthKey)
            request.Headers.TryAddWithoutValidation("X-Auth-Key", Convert.ToBase64String(_account.AuthKey));
        return _client.SendAsync(request);
    }

    [TestMethod]
    public async Task A_marked_command_is_forbidden_without_a_step_up_and_succeeds_right_after_one()
    {
        await SignInAsync();

        var refused = await SensitiveChangeAsync();
        Assert.AreEqual(HttpStatusCode.Forbidden, refused.StatusCode);
        var body = await refused.Content.ReadFromJsonAsync<JsonElement>();
        Assert.IsFalse(body.GetProperty("isValid").GetBoolean());
        Assert.IsTrue(body.GetProperty("errors").TryGetProperty("StepUpRequired", out _));

        var stepUp = await StepUpAsync(_account.LoginPassword);
        Assert.AreEqual(HttpStatusCode.OK, stepUp.StatusCode, await stepUp.Content.ReadAsStringAsync());
        UseToken(await TokenOf(stepUp));

        var allowed = await SensitiveChangeAsync();
        Assert.AreEqual(HttpStatusCode.OK, allowed.StatusCode, await allowed.Content.ReadAsStringAsync());
    }

    [TestMethod]
    public async Task A_step_up_does_not_replace_the_auth_key()
    {
        await SignInAsync();
        UseToken(await TokenOf(await StepUpAsync(_account.LoginPassword)));

        var response = await SensitiveChangeAsync(withAuthKey: false);

        Assert.AreEqual(HttpStatusCode.Forbidden, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.IsTrue(body.GetProperty("errors").TryGetProperty("AuthKey", out _));
    }

    [TestMethod]
    public async Task A_wrong_password_is_a_field_error()
    {
        await SignInAsync();

        var response = await StepUpAsync("not the password");

        Assert.AreEqual(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.IsTrue(body.GetProperty("errors").TryGetProperty("Password", out _));
    }

    [TestMethod]
    public async Task Five_wrong_passwords_lock_the_account_out()
    {
        await SignInAsync();

        HttpResponseMessage response = null!;
        for (var i = 0; i < 5; i++)
            response = await StepUpAsync("not the password");

        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.IsTrue(body.GetProperty("errors").TryGetProperty("LockedOut", out _));
        var locked = await _factory.CreateHttpsClient().PostAsJsonAsync("/auth/login",
            new { email = _account.Email, password = _account.LoginPassword });
        Assert.AreEqual(HttpStatusCode.BadRequest, locked.StatusCode);
    }

    [TestMethod]
    public async Task Without_a_session_the_step_up_is_unauthorized()
    {
        var response = await _factory.CreateHttpsClient().PostAsJsonAsync("/auth/step-up", new { password = "x" });

        Assert.AreEqual(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [TestMethod]
    public async Task A_refreshed_token_has_no_step_up_claim()
    {
        await SignInAsync();
        UseToken(await TokenOf(await StepUpAsync(_account.LoginPassword)));
        Assert.AreEqual(HttpStatusCode.OK, (await SensitiveChangeAsync()).StatusCode);

        using var refresh = new HttpRequestMessage(HttpMethod.Post, "/auth/refresh");
        refresh.Headers.Add("X-Requested-With", "XMLHttpRequest");
        var refreshed = await _client.SendAsync(refresh);
        Assert.AreEqual(HttpStatusCode.OK, refreshed.StatusCode, await refreshed.Content.ReadAsStringAsync());
        UseToken(await TokenOf(refreshed));

        Assert.AreEqual(HttpStatusCode.Forbidden, (await SensitiveChangeAsync()).StatusCode);
    }
}