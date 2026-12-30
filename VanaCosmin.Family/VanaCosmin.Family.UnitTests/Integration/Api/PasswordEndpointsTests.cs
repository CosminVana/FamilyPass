using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.DependencyInjection;
using System.Buffers.Binary;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class PasswordEndpointsTests : IDisposable
{
    private const string Email = "ana@example.com";
    private const string NewPassword = "another long and unique passphrase";

    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    private async Task RegisterAsync(string email = Email)
    {
        var command = TestRegistration.Command(email: email);
        var register = await _factory.CreateHttpsClient().PostAsJsonAsync("/auth/register",
            new { email, loginPassword = command.LoginPassword, authKey = command.AuthKey, keyBundle = command.KeyBundle });
        Assert.AreEqual(HttpStatusCode.OK, register.StatusCode, await register.Content.ReadAsStringAsync());
    }

    private async Task<HttpClient> SignInAsync(string email = Email, string password = TestRegistration.LoginPassword)
    {
        var client = _factory.CreateHttpsClient();
        client.DefaultRequestHeaders.Add("X-Requested-With", "XMLHttpRequest");
        var login = await client.PostAsJsonAsync("/auth/login", new { email, password, deviceName = "Laptop" });
        Assert.AreEqual(HttpStatusCode.OK, login.StatusCode, await login.Content.ReadAsStringAsync());
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static Task<HttpResponseMessage> ChangeAsync(HttpClient client, string current, string next) =>
        client.PutAsJsonAsync("/account/password", new { currentPassword = current, newPassword = next });

    private async Task<(string UserId, string Token)> ResetTokenAsync()
    {
        using var scope = _factory.Services.CreateScope();
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var user = (await userManager.FindByEmailAsync(Email))!;
        return (user.Id.ToString(), await userManager.GeneratePasswordResetTokenAsync(user));
    }
    [TestMethod]
    public async Task Changing_the_password_needs_a_session()
    {
        var response = await ChangeAsync(_factory.CreateHttpsClient(), "x", NewPassword);

        Assert.AreEqual(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [TestMethod]
    public async Task Change_needs_no_auth_key_ends_other_sessions_and_keeps_this_one()
    {
        await RegisterAsync();
        var thisDevice = await SignInAsync();
        var otherDevice = await SignInAsync();
        Assert.AreEqual(HttpStatusCode.OK, (await otherDevice.GetAsync("/account/keys")).StatusCode);

        var change = await ChangeAsync(thisDevice, TestRegistration.LoginPassword, NewPassword);

        Assert.AreEqual(HttpStatusCode.NoContent, change.StatusCode, await change.Content.ReadAsStringAsync());
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await otherDevice.GetAsync("/account/keys")).StatusCode, "the access token is refused at once");
        Assert.AreEqual(HttpStatusCode.OK, (await thisDevice.PostAsync("/auth/refresh", null)).StatusCode, "the current session survives");
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await otherDevice.PostAsync("/auth/refresh", null)).StatusCode, "other sessions end");
        Assert.AreEqual(HttpStatusCode.OK, (await _factory.CreateHttpsClient().PostAsJsonAsync("/auth/login", new { email = Email, password = NewPassword })).StatusCode);
    }

    [TestMethod]
    public async Task Change_with_a_wrong_current_password_is_a_400_with_the_field()
    {
        await RegisterAsync();
        var client = await SignInAsync();

        var response = await ChangeAsync(client, "not the password", NewPassword);

        Assert.AreEqual(HttpStatusCode.BadRequest, response.StatusCode);
        var errors = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errors");
        Assert.IsTrue(errors.EnumerateObject().Any(p => p.Name.Equals("CurrentPassword", StringComparison.OrdinalIgnoreCase)));
    }

    [TestMethod]
    public async Task Forgot_answers_202_for_known_and_unknown_emails_alike()
    {
        await RegisterAsync();
        var client = _factory.CreateHttpsClient();

        var known = await client.PostAsJsonAsync("/auth/forgot-password", new { email = Email });
        var unknown = await client.PostAsJsonAsync("/auth/forgot-password", new { email = "nobody@example.com" });

        Assert.AreEqual(HttpStatusCode.Accepted, known.StatusCode);
        Assert.AreEqual(HttpStatusCode.Accepted, unknown.StatusCode);
        Assert.AreEqual(await known.Content.ReadAsStringAsync(), await unknown.Content.ReadAsStringAsync());
    }

    [TestMethod]
    public async Task Forgot_is_rate_limited_per_email()
    {
        var client = _factory.CreateHttpsClient();

        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 7; i++)
            statuses.Add((await client.PostAsJsonAsync("/auth/forgot-password", new { email = "ana@example.com" })).StatusCode);

        Assert.AreEqual(5, statuses.Count(s => s == HttpStatusCode.Accepted));
        Assert.AreEqual(2, statuses.Count(s => s == HttpStatusCode.TooManyRequests));
    }

    [TestMethod]
    public async Task The_emailed_link_resets_the_password_and_ends_every_session()
    {
        await RegisterAsync();
        var session = await SignInAsync();
        Assert.AreEqual(HttpStatusCode.OK, (await session.GetAsync("/account/keys")).StatusCode);
        var anonymous = _factory.CreateHttpsClient();

        var forgot = await anonymous.PostAsJsonAsync("/auth/forgot-password", new { email = Email });
        Assert.AreEqual(HttpStatusCode.Accepted, forgot.StatusCode);
        Assert.AreEqual(1, _factory.SentEmailCount, "the reset email is sent");
        var (userId, token) = await ResetTokenAsync();
        var reset = await anonymous.PostAsJsonAsync("/auth/reset-password", new { userId, token, newPassword = NewPassword });

        Assert.AreEqual(HttpStatusCode.NoContent, reset.StatusCode, await reset.Content.ReadAsStringAsync());
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await session.GetAsync("/account/keys")).StatusCode, "the access token is refused at once");
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await session.PostAsync("/auth/refresh", null)).StatusCode);
        Assert.AreEqual(HttpStatusCode.BadRequest,
            (await anonymous.PostAsJsonAsync("/auth/login", new { email = Email, password = TestRegistration.LoginPassword })).StatusCode);
        Assert.AreEqual(HttpStatusCode.OK,
            (await anonymous.PostAsJsonAsync("/auth/login", new { email = Email, password = NewPassword })).StatusCode);
    }

    [TestMethod]
    [DataRow(59, HttpStatusCode.NoContent)]
    [DataRow(61, HttpStatusCode.BadRequest)]
    public async Task A_reset_link_works_for_one_hour(int ageInMinutes, HttpStatusCode expected)
    {
        await RegisterAsync();
        var (userId, token) = await ResetTokenAsync();

        var response = await _factory.CreateHttpsClient().PostAsJsonAsync("/auth/reset-password",
            new { userId, token = CreatedMinutesAgo(token, ageInMinutes), newPassword = NewPassword });

        Assert.AreEqual(expected, response.StatusCode, await response.Content.ReadAsStringAsync());
    }

    private string CreatedMinutesAgo(string token, int minutes)
    {
        var protector = _factory.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector(PasswordResetTokenProvider.ProviderName);
        var content = protector.Unprotect(Convert.FromBase64String(token));
        BinaryPrimitives.WriteInt64LittleEndian(content, DateTimeOffset.UtcNow.AddMinutes(-minutes).UtcTicks);
        return Convert.ToBase64String(protector.Protect(content));
    }

    [TestMethod]
    public async Task Reset_with_a_bad_token_is_a_400()
    {
        await RegisterAsync();

        var response = await _factory.CreateHttpsClient().PostAsJsonAsync("/auth/reset-password",
            new { userId = Guid.NewGuid(), token = "bad", newPassword = NewPassword });

        Assert.AreEqual(HttpStatusCode.BadRequest, response.StatusCode);
    }
}