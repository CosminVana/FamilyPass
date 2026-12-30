using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using VanaCosmin.Family.Api.Initialization;
using VanaCosmin.Family.Common.Identity;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class SettingChecksTests : IDisposable
{
    private const string Email = "operator@example.com";

    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    private async Task<HttpClient> SignedInAsync(string? extraRole = null)
    {
        var client = _factory.CreateHttpsClient();
        var account = TestRegistration.Command(email: Email);
        await client.PostAsJsonAsync("/auth/register",
            new { email = account.Email, loginPassword = account.LoginPassword, authKey = account.AuthKey, keyBundle = account.KeyBundle });
        if (extraRole is not null)
            await GiveRoleAsync(extraRole);

        var login = await client.PostAsJsonAsync("/auth/login", new { email = account.Email, password = account.LoginPassword });
        var body = await login.Content.ReadFromJsonAsync<JsonElement>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", body.GetProperty("accessToken").GetString());
        return client;
    }

    private async Task GiveRoleAsync(string role)
    {
        using var scope = _factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var result = await users.AddToRoleAsync((await users.FindByEmailAsync(Email))!, role);
        Assert.IsTrue(result.Succeeded);
    }

    [TestMethod]
    public async Task Nobody_signed_out_can_read_the_checks() =>
        Assert.AreEqual(HttpStatusCode.Unauthorized, (await _factory.CreateHttpsClient().GetAsync(SettingChecks.Path)).StatusCode);

    [TestMethod]
    [DataRow(null)]
    [DataRow(Roles.Administrator)]
    public async Task Other_users_are_refused(string? role) =>
        Assert.AreEqual(HttpStatusCode.Forbidden, (await (await SignedInAsync(role)).GetAsync(SettingChecks.Path)).StatusCode);

    [TestMethod]
    public async Task A_global_administrator_sees_every_check_and_no_secret()
    {
        _factory.WithSetting("ConnectionStrings:ApplicationDbContext", "Server=sql;Database=x;User ID=sa;Password=a-database-secret");
        var client = await SignedInAsync(Roles.GlobalAdministrator);

        var response = await client.GetAsync(SettingChecks.Path);

        Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
        var text = await response.Content.ReadAsStringAsync();
        var result = JsonSerializer.Deserialize<JsonElement>(text);
        var unsafeSettings = result.GetProperty("checks").EnumerateArray()
            .Where(check => !check.GetProperty("safe").GetBoolean())
            .Select(check => check.GetProperty("setting").GetString()!)
            .ToList();
        Assert.IsFalse(result.GetProperty("safe").GetBoolean());
        Assert.Contains("ConnectionStrings:ApplicationDbContext", unsafeSettings);
        Assert.Contains("EmailConfig:DeliveryMethod", unsafeSettings);
        Assert.DoesNotContain("CorsConfig:AllowedOrigins", unsafeSettings);
        Assert.DoesNotContain("a-database-secret", text);
        Assert.DoesNotContain("integration-test-secret", text);
    }

    [TestMethod]
    [DataRow("true", "203.0.113.7", true)]
    [DataRow("true", "203.0.113.7, 198.51.100.9", false)]
    [DataRow("false", "203.0.113.7", false)]
    public async Task The_visitors_address_is_checked_with_the_request_itself(string enabled, string forwardedFor, bool safe)
    {
        _factory.WithSetting("ForwardedHeaders_Enabled", enabled);
        var client = await SignedInAsync(Roles.GlobalAdministrator);
        client.DefaultRequestHeaders.Add("X-Forwarded-For", forwardedFor);

        var result = await client.GetFromJsonAsync<JsonElement>(SettingChecks.Path);

        var check = result.GetProperty("checks").EnumerateArray()
            .Single(c => c.GetProperty("setting").GetString() == SettingChecks.VisitorAddressSetting);
        Assert.AreEqual(safe, check.GetProperty("safe").GetBoolean());
        if (safe)
            Assert.AreEqual(forwardedFor, result.GetProperty("yourAddress").GetString());
    }
}