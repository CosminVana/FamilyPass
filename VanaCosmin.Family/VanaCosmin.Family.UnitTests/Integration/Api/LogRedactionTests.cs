using Microsoft.Extensions.Logging;
using System.Net.Http.Json;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class LogRedactionTests : IDisposable
{
    private const string Password = "Pa55word-that-must-never-be-logged";
    private const string BearerToken = "bearer-token-that-must-never-be-logged";
    private const string CookieValue = "cookie-value-that-must-never-be-logged";
    private const string AuthKey = "auth-key-that-must-never-be-logged";

    private readonly ApiFactory _factory = new ApiFactory().WithSetting("Serilog:MinimumLevel:Default", "Verbose");

    public void Dispose() => _factory.Dispose();

    [TestMethod]
    public async Task Passwords_credentials_and_auth_keys_never_reach_the_logs()
    {
        var client = _factory.CreateHttpsClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/auth/login?token=query-token-must-not-be-logged")
        {
            Content = JsonContent.Create(new { email = "ana@example.com", password = Password }),
        };
        request.Headers.TryAddWithoutValidation("Authorization", $"Bearer {BearerToken}");
        request.Headers.TryAddWithoutValidation("Cookie", $"fv_refresh={CookieValue}");
        request.Headers.TryAddWithoutValidation("X-Auth-Key", AuthKey);
        request.Headers.TryAddWithoutValidation("User-Agent", "redaction-test-agent");

        await client.SendAsync(request);

        var logged = _factory.Logs.Everything();
        StringAssert.Contains(logged, "/auth/login", "the request itself is logged");
        StringAssert.Contains(logged, "redaction-test-agent", "allow-listed headers are logged");
        foreach (var secret in new[] { Password, BearerToken, CookieValue, AuthKey, "query-token-must-not-be-logged" })
            Assert.IsFalse(logged.Contains(secret), $"Found a secret in the logs: {secret}");
    }

    [TestMethod]
    public async Task Sensitive_properties_logged_by_any_component_are_redacted()
    {
        _ = _factory.CreateHttpsClient();
        var logger = _factory.Services.GetService(typeof(ILogger<LogRedactionTests>)) as ILogger<LogRedactionTests>;

        logger!.LogInformation("User {Email} sent {Password} and {@Request}", "ana@example.com", Password,
            new { Headers = new Dictionary<string, string> { ["Authorization"] = BearerToken, ["Accept"] = "json" } });

        var logged = _factory.Logs.Everything();
        StringAssert.Contains(logged, "ana@example.com");
        StringAssert.Contains(logged, "[REDACTED]");
        Assert.IsFalse(logged.Contains(Password));
        Assert.IsFalse(logged.Contains(BearerToken));
    }
}