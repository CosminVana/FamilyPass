using Serilog.Events;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using VanaCosmin.Family.Api.Middleware;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class SecurityPipelineTests : IDisposable
{
    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    [TestMethod]
    public async Task Every_response_carries_the_security_headers()
    {
        var response = await _factory.CreateHttpsClient().GetAsync("/auth/current-user-details");

        Assert.AreEqual(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.AreEqual("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.AreEqual("DENY", response.Headers.GetValues("X-Frame-Options").Single());
        Assert.AreEqual("no-referrer", response.Headers.GetValues("Referrer-Policy").Single());
        StringAssert.Contains(response.Headers.GetValues("Permissions-Policy").Single(), "camera=()");
        Assert.AreEqual("default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
            response.Headers.GetValues("Content-Security-Policy").Single());
    }

    [TestMethod]
    [DataRow("/test-endpoints/ok")]
    [DataRow("/test-endpoints/throw")]
    [DataRow("/auth/current-user-details")]
    [DataRow("/health")]
    [DataRow("/nothing-here")]
    public async Task No_response_may_be_kept_by_the_browser(string path)
    {
        var response = await _factory.CreateHttpsClient().GetAsync(path);

        Assert.IsTrue(response.Headers.CacheControl?.NoStore);
    }

    [TestMethod]
    public async Task Hsts_is_sent_outside_development()
    {
        var response = await _factory.CreateHttpsClient("api.example.test").GetAsync("/test-endpoints/ok");

        StringAssert.Contains(response.Headers.GetValues("Strict-Transport-Security").Single(), "max-age=31536000");
    }

    [TestMethod]
    public async Task Server_error_quotes_the_correlation_id_from_the_log_and_hides_details()
    {
        var client = _factory.CreateHttpsClient();
        client.DefaultRequestHeaders.Add(CorrelationIdMiddleware.HeaderName, "abc-123");

        var response = await client.GetAsync("/test-endpoints/throw");
        var body = await response.Content.ReadAsStringAsync();

        Assert.AreEqual(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.AreEqual("abc-123", response.Headers.GetValues(CorrelationIdMiddleware.HeaderName).Single());
        StringAssert.Contains(body, "Reference: abc-123");
        Assert.IsFalse(body.Contains(TestEndpointsController.ExceptionDetail));
        Assert.IsTrue(_factory.Logs.Events.Any(e =>
            e.Level == LogEventLevel.Error
            && e.RenderMessage().Contains("reference \"abc-123\"")
            && e.Properties.TryGetValue(CorrelationIdMiddleware.LogProperty, out var id)
            && id.ToString() == "\"abc-123\""));
    }

    [TestMethod]
    [DataRow("")]
    [DataRow("<script>alert(1)</script>")]
    public async Task Missing_or_unsafe_correlation_ids_are_replaced(string incoming)
    {
        var client = _factory.CreateHttpsClient();
        if (incoming.Length > 0)
            client.DefaultRequestHeaders.TryAddWithoutValidation(CorrelationIdMiddleware.HeaderName, incoming);

        var response = await client.GetAsync("/test-endpoints/ok");

        var id = response.Headers.GetValues(CorrelationIdMiddleware.HeaderName).Single();
        Assert.IsTrue(Guid.TryParseExact(id, "N", out _));
    }

    [TestMethod]
    public async Task Bodies_over_256_KiB_are_rejected_with_413()
    {
        var huge = new StringContent($"{{\"email\":\"a@example.com\",\"password\":\"{new string('x', 300 * 1024)}\"}}", Encoding.UTF8, "application/json");

        var response = await _factory.CreateHttpsClient().PostAsync("/auth/login", huge);

        Assert.AreEqual(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
    }

    [TestMethod]
    public async Task Normal_bodies_pass_the_size_limit()
    {
        var response = await _factory.CreateHttpsClient().PostAsJsonAsync("/auth/login", new { email = "a@example.com", password = "x" });

        Assert.AreEqual(HttpStatusCode.BadRequest, response.StatusCode);
    }
}