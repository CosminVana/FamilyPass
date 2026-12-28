using System.Net;
using System.Net.Http.Json;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class RateLimitingTests : IDisposable
{
    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    private static object Credentials(int i) => new { email = $"user{i}@example.com", password = "wrong password" };

    [TestMethod]
    public async Task Twenty_rapid_logins_from_one_ip_get_429_with_retry_after()
    {
        var client = _factory.CreateHttpsClient();

        var responses = new List<HttpResponseMessage>();
        for (var i = 0; i < 20; i++)
            responses.Add(await client.PostAsJsonAsync("/auth/login", Credentials(i)));

        var rejected = responses.Where(r => r.StatusCode == HttpStatusCode.TooManyRequests).ToList();
        Assert.HasCount(10, rejected, "10 per IP per minute are allowed");
        Assert.IsTrue(int.Parse(rejected[0].Headers.GetValues("Retry-After").Single()) is > 0 and <= 60);
    }

    [TestMethod]
    public async Task Logins_naming_one_email_are_limited_per_email()
    {
        var client = _factory.CreateHttpsClient();

        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 7; i++)
            statuses.Add((await client.PostAsJsonAsync("/auth/login", new { email = "Ana@Example.com ", password = "wrong" })).StatusCode);

        CollectionAssert.AreEqual(
            new[] { HttpStatusCode.BadRequest, HttpStatusCode.BadRequest, HttpStatusCode.BadRequest, HttpStatusCode.BadRequest, HttpStatusCode.BadRequest, HttpStatusCode.TooManyRequests, HttpStatusCode.TooManyRequests },
            statuses);
    }

    [TestMethod]
    public async Task Refresh_and_logout_are_not_in_the_credential_bucket()
    {
        var client = _factory.CreateHttpsClient();
        client.DefaultRequestHeaders.Add("X-Requested-With", "XMLHttpRequest");

        for (var i = 0; i < 12; i++)
            await client.PostAsync("/auth/refresh", null);
        var logout = await client.PostAsync("/auth/logout", null);
        var login = await client.PostAsJsonAsync("/auth/login", Credentials(0));

        Assert.AreEqual(HttpStatusCode.NoContent, logout.StatusCode);
        Assert.AreEqual(HttpStatusCode.BadRequest, login.StatusCode);
    }

    [TestMethod]
    public async Task Non_auth_endpoints_use_the_default_policy()
    {
        _factory.WithSetting("RateLimitConfig:DefaultPerUserPerMinute", "3");
        var client = _factory.CreateHttpsClient();

        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 4; i++)
            statuses.Add((await client.GetAsync("/test-endpoints/ok")).StatusCode);

        Assert.AreEqual(HttpStatusCode.TooManyRequests, statuses[^1]);
        Assert.AreEqual(3, statuses.Count(s => s == HttpStatusCode.OK));
    }
}