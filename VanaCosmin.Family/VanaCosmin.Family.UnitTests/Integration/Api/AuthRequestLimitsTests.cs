using Microsoft.AspNetCore.TestHost;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class AuthRequestLimitsTests : IDisposable
{
    private const string Login = """{"email":"ana@example.com","password":"wrong"}""";

    private readonly ApiFactory _factory = new ApiFactory().WithSetting("RateLimitConfig:AuthPerIpPerMinute", "1000");

    public void Dispose() => _factory.Dispose();

    private static StringContent Content(string body, string mediaType = "application/json") =>
        new(body, Encoding.UTF8, MediaTypeHeaderValue.Parse(mediaType));

    private static async Task<HttpStatusCode> PostAsync(HttpClient client, HttpContent content) =>
        (await client.PostAsync("/auth/login", content)).StatusCode;

    [TestMethod]
    [DataRow("""{"email":"ana@example.com","email":"ana@example.com","password":"wrong"}""")]
    [DataRow("""{"email":"other@example.com","Email":"ana@example.com","password":"wrong"}""")]
    [DataRow("""{"email":1,"EMAIL":"ana@example.com","password":"wrong"}""")]
    [DataRow("""{"email":"\ud800@example.com","password":"wrong"}""")]
    [DataRow("""{"email":"\uff41na@example.com","password":"wrong"}""")]
    [DataRow("""{"email":"a\u200bna@example.com","password":"wrong"}""")]
    [DataRow("""{"email":"ana@example.com","password":""")]
    public async Task A_body_whose_email_is_ambiguous_is_refused_before_the_password_is_checked(string body)
    {
        var response = await _factory.CreateHttpsClient().PostAsync("/auth/login", Content(body));

        Assert.AreEqual(HttpStatusCode.BadRequest, response.StatusCode);
        StringAssert.Contains(await response.Content.ReadAsStringAsync(), "The request is not valid.");
    }

    [TestMethod]
    [DataRow("text/json")]
    [DataRow("application/problem+json")]
    [DataRow("text/plain")]
    public async Task Only_application_json_is_accepted(string mediaType)
    {
        Assert.AreEqual(HttpStatusCode.UnsupportedMediaType,
            await PostAsync(_factory.CreateHttpsClient(), Content(Login, mediaType)));
    }

    [TestMethod]
    [DataRow(false)]
    [DataRow(true)]
    public async Task A_large_body_is_refused(bool chunked)
    {
        var body = Login.Replace("wrong", new string('x', 20 * 1024));
        using var request = new HttpRequestMessage(HttpMethod.Post, "/auth/login") { Content = Content(body) };
        request.Headers.TransferEncodingChunked = chunked;
        if (chunked)
            request.Content.Headers.ContentLength = null;

        var response = await _factory.CreateHttpsClient().SendAsync(request);

        Assert.AreEqual(HttpStatusCode.RequestEntityTooLarge, response.StatusCode);
    }

    [TestMethod]
    public async Task A_registration_may_carry_the_largest_valid_key_bundle()
    {
        var command = TestRegistration.Command();
        var bundle = command.KeyBundle with
        {
            EncryptedContacts = CryptoBlobFactory.Create(60 * 1024),
            PersonalVault = command.KeyBundle.PersonalVault with { EncryptedRoster = CryptoBlobFactory.Create(60 * 1024) },
        };

        var response = await _factory.CreateHttpsClient().PostAsJsonAsync("/auth/register",
            new { email = command.Email, loginPassword = command.LoginPassword, authKey = command.AuthKey, keyBundle = bundle });

        Assert.AreEqual(HttpStatusCode.OK, response.StatusCode, await response.Content.ReadAsStringAsync());
    }

    [TestMethod]
    public async Task Addresses_of_one_ipv6_network_share_the_limit()
    {
        _factory.WithSetting("RateLimitConfig:AuthPerIpPerMinute", "3");
        _factory.CreateHttpsClient();

        async Task<int> FromAsync(string address, int user)
        {
            var body = Encoding.UTF8.GetBytes($$"""{"email":"user{{user}}@example.com","password":"wrong"}""");
            var context = await _factory.Server.SendAsync(c =>
            {
                c.Connection.RemoteIpAddress = IPAddress.Parse(address);
                c.Request.Method = "POST";
                c.Request.Scheme = "https";
                c.Request.Path = "/auth/login";
                c.Request.ContentType = "application/json";
                c.Request.ContentLength = body.Length;
                c.Request.Body = new MemoryStream(body);
            });
            return context.Response.StatusCode;
        }

        var sameNetwork = new List<int>();
        for (var i = 1; i <= 4; i++)
            sameNetwork.Add(await FromAsync($"2001:db8:0:1::{i}", i));

        CollectionAssert.AreEqual(new[] { 400, 400, 400, 429 }, sameNetwork);
        Assert.AreEqual(400, await FromAsync("2001:db8:0:2::1", 5));
        Assert.AreEqual(400, await FromAsync("203.0.113.7", 6));
    }

    [TestMethod]
    public async Task Sign_ins_beyond_the_queue_get_429_and_nothing_else_waits()
    {
        _factory.WithSetting("PasswordHashingConfig:MaxConcurrentHashes", "1");
        _factory.WithSetting("PasswordHashingConfig:QueueLimit", "2");
        var client = _factory.CreateHttpsClient();
        await PostAsync(client, Content(Login));

        var logins = Enumerable.Range(0, 30)
            .Select(i => client.PostAsJsonAsync("/auth/login", new { email = $"user{i}@example.com", password = "wrong" }))
            .ToArray();
        var statuses = (await Task.WhenAll(logins)).Select(r => r.StatusCode).ToList();

        Assert.IsGreaterThan(0, statuses.Count(s => s == HttpStatusCode.TooManyRequests));
        Assert.IsGreaterThanOrEqualTo(3, statuses.Count(s => s == HttpStatusCode.BadRequest));
        Assert.AreEqual(HttpStatusCode.BadRequest, await PostAsync(client, Content(Login)), "the slots are free again");
    }
}
