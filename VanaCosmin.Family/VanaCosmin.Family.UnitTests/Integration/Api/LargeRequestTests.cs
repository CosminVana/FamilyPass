using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class LargeRequestTests : IDisposable
{
    private const long Large = 2 * 1024 * 1024;
    private const int MoreThanTheServerBuffers = 256 * 1024;
    private const string VaultRotation = "/vaults/3f2504e0-4f89-41d3-9a0c-0305e82c3301/rotate";
    private const string AccountRotation = "/account/keys/rotate";

    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(20);

    private readonly ApiFactory _factory = new ApiFactory()
        .WithSetting("RequestLimitsConfig:MaxConcurrentLargeRequests", "1")
        .WithSetting("RequestLimitsConfig:LargeRequestQueueLimit", "0");

    public void Dispose() => _factory.Dispose();

    private async Task<Sender> SignInAsync(string email)
    {
        var client = _factory.CreateHttpsClient();
        var account = TestRegistration.Command(email: email);
        await client.PostAsJsonAsync("/auth/register",
            new { email = account.Email, loginPassword = account.LoginPassword, authKey = account.AuthKey, keyBundle = account.KeyBundle });
        var login = await client.PostAsJsonAsync("/auth/login", new { email = account.Email, password = account.LoginPassword, deviceName = "Laptop" });
        var token = (await login.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return new Sender(client, Convert.ToBase64String(account.AuthKey));
    }

    private static Task<HttpResponseMessage> SendAsync(Sender sender, HttpContent content, string? authKey, string path = VaultRotation)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = content };
        if (authKey is not null)
            request.Headers.Add("X-Auth-Key", authKey);
        return sender.Client.SendAsync(request).WaitAsync(Patience);
    }

    private static async Task<HttpStatusCode> StatusAsync(Sender sender, long? length)
    {
        using var content = new UnfinishedContent(length);
        content.Finish();
        return (await SendAsync(sender, content, sender.AuthKey)).StatusCode;
    }

    [TestMethod]
    [DataRow(VaultRotation, Large, "Missing")]
    [DataRow(VaultRotation, null, "Invalid")]
    [DataRow(AccountRotation, Large, "Invalid")]
    [DataRow(AccountRotation, null, "Missing")]
    public async Task Without_the_right_auth_key_it_is_refused_before_the_body_arrives(string path, long? length, string reason)
    {
        var ana = await SignInAsync("ana@example.com");
        using var content = new UnfinishedContent(length);

        var response = await SendAsync(ana, content, reason == "Missing" ? null : Convert.ToBase64String(new byte[32]), path);

        Assert.AreEqual(HttpStatusCode.Forbidden, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.IsFalse(body.GetProperty("isValid").GetBoolean());
        Assert.IsTrue(body.GetProperty("errors").TryGetProperty("AuthKey", out _));
        using var scope = _factory.Services.CreateScope();
        var failure = await scope.ServiceProvider.GetRequiredService<ApplicationDbContext>().AuditLogs
            .AsNoTracking().SingleAsync(a => a.Action == AuditAction.AuthKeyFailed);
        StringAssert.Contains(failure.Details, $"\"reason\":\"{reason}\"");
        Assert.AreEqual(1, _factory.SentEmailCount);
    }

    [TestMethod]
    public async Task Without_a_session_it_is_unauthorized_before_the_body_arrives()
    {
        using var content = new UnfinishedContent(Large);

        var response = await SendAsync(new Sender(_factory.CreateHttpsClient(), string.Empty), content, null);

        Assert.AreEqual(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [TestMethod]
    public async Task Only_a_few_are_handled_at_a_time_and_small_ones_never_wait()
    {
        var ana = await SignInAsync("ana@example.com");
        var ben = await SignInAsync("ben@example.com");
        using var content = new UnfinishedContent(Large);
        var running = SendAsync(ana, content, ana.AuthKey);
        await content.BeingRead.WaitAsync(Patience);

        Assert.AreEqual(HttpStatusCode.TooManyRequests, await StatusAsync(ben, Large));
        Assert.AreEqual(HttpStatusCode.TooManyRequests, await StatusAsync(ben, null));
        Assert.AreNotEqual(HttpStatusCode.TooManyRequests, await StatusAsync(ben, 2));
        Assert.AreNotEqual(HttpStatusCode.TooManyRequests, await StatusAsync(ana, 2));

        content.Finish();
        Assert.AreNotEqual(HttpStatusCode.TooManyRequests, (await running).StatusCode);
        Assert.AreNotEqual(HttpStatusCode.TooManyRequests, await StatusAsync(ben, Large));
    }

    [TestMethod]
    public async Task One_user_cannot_take_every_place()
    {
        _factory.WithSetting("RequestLimitsConfig:MaxConcurrentLargeRequests", "2");
        var ana = await SignInAsync("ana@example.com");
        var ben = await SignInAsync("ben@example.com");
        using var content = new UnfinishedContent(Large);
        var running = SendAsync(ana, content, ana.AuthKey);
        await content.BeingRead.WaitAsync(Patience);

        Assert.AreEqual(HttpStatusCode.TooManyRequests, await StatusAsync(ana, Large));
        Assert.AreNotEqual(HttpStatusCode.TooManyRequests, await StatusAsync(ben, Large));
        content.Finish();
        await running;
    }

    [TestMethod]
    public async Task One_that_never_finishes_loses_its_place_to_the_next_in_line()
    {
        _factory.WithSetting("RequestLimitsConfig:LargeRequestSeconds", "2").WithSetting("RequestLimitsConfig:LargeRequestQueueLimit", "1");
        var ana = await SignInAsync("ana@example.com");
        var ben = await SignInAsync("ben@example.com");
        using var content = new UnfinishedContent(Large);
        var running = SendAsync(ana, content, ana.AuthKey);
        await content.BeingRead.WaitAsync(Patience);

        var next = StatusAsync(ben, Large);

        var failure = await Assert.ThrowsAsync<Exception>(() => running);
        Assert.IsNotInstanceOfType<TimeoutException>(failure);
        Assert.AreNotEqual(HttpStatusCode.TooManyRequests, await next);
    }

    private sealed record Sender(HttpClient Client, string AuthKey);

    private sealed class UnfinishedContent : HttpContent
    {
        private readonly long? _length;
        private readonly TaskCompletionSource _beingRead = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _finished = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public UnfinishedContent(long? length)
        {
            _length = length;
            Headers.ContentType = new MediaTypeHeaderValue("application/json");
        }

        public Task BeingRead => _beingRead.Task;

        public void Finish() => _finished.TrySetResult();

        protected override async Task SerializeToStreamAsync(Stream stream, TransportContext? context)
        {
            await stream.WriteAsync(Encoding.UTF8.GetBytes(new string(' ', MoreThanTheServerBuffers) + "{"));
            _beingRead.TrySetResult();
            await _finished.Task;
            await stream.WriteAsync(Encoding.UTF8.GetBytes("}"));
        }

        protected override bool TryComputeLength(out long length)
        {
            length = _length ?? 0;
            return _length is not null;
        }

        protected override void Dispose(bool disposing)
        {
            Finish();
            base.Dispose(disposing);
        }
    }
}