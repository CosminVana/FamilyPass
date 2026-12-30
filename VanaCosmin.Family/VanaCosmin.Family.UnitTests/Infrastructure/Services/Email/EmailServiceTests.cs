using Microsoft.Extensions.Logging.Abstractions;
using NSubstitute;
using NSubstitute.ExceptionExtensions;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.Services.Email;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Infrastructure.Services.Email;

[TestClass]
public sealed class EmailServiceTests : IDisposable
{
    private static readonly EmailMessage First = new("a@example.com", "First", "text", "<p>html</p>");
    private static readonly EmailMessage Second = new("b@example.com", "Second", "text", "<p>html</p>");

    private readonly IEmailTransport _transport = Substitute.For<IEmailTransport>();
    private readonly IEmailOutbox _outbox = Substitute.For<IEmailOutbox>();

    private readonly SqliteDbContextFactory _database = new();

    public void Dispose() => _database.Dispose();

    private BackgroundEmailOutbox Outbox(EmailLimitsConfig? limits = null)
    {
        limits ??= new EmailLimitsConfig();
        var counter = new DailyEmailCounter(EmailLimiterFactory.Create(_database, limits, TimeProvider.System), limits, _transport,
            NullLogger<DailyEmailCounter>.Instance);
        return new BackgroundEmailOutbox(_transport, counter, NullLogger<BackgroundEmailOutbox>.Instance);
    }

    private async Task WaitForSendsAsync(int count)
    {
        for (var i = 0; i < 200 && _transport.ReceivedCalls().Count() < count; i++)
            await Task.Delay(10);
    }

    [TestMethod]
    public async Task Queued_messages_are_released_only_when_flushed_and_only_once()
    {
        var service = new EmailService(_outbox);
        service.Enqueue(First);
        service.Enqueue(Second);

        await _outbox.DidNotReceiveWithAnyArgs().PostAsync(default!, default);
        await service.SendQueuedAsync(CancellationToken.None);
        await service.SendQueuedAsync(CancellationToken.None);

        await _outbox.Received(1).PostAsync(First, Arg.Any<CancellationToken>());
        await _outbox.Received(1).PostAsync(Second, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Discarded_messages_are_never_sent()
    {
        var service = new EmailService(_outbox);
        service.Enqueue(First);
        service.DiscardQueued();
        service.Enqueue(Second);

        await service.SendQueuedAsync(CancellationToken.None);

        await _outbox.DidNotReceive().PostAsync(First, Arg.Any<CancellationToken>());
        await _outbox.Received(1).PostAsync(Second, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    [DataRow("operator@example.com", 1)]
    [DataRow("", 0)]
    public async Task The_operator_is_told_once_when_the_daily_limit_is_reached_and_emails_still_go_out(string alertAddress, int alerts)
    {
        using var outbox = Outbox(new EmailLimitsConfig { DailyLimit = 2, AlertAddress = alertAddress });

        foreach (var message in new[] { First, First, Second, Second })
            await outbox.PostAsync(message, CancellationToken.None);
        await outbox.StopAsync(CancellationToken.None);

        await _transport.Received(alerts).SendAsync(Arg.Is<EmailMessage>(m => m.To == "operator@example.com"), Arg.Any<CancellationToken>());
        await _transport.Received(2).SendAsync(Second, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Emails_go_out_when_they_can_not_be_counted()
    {
        using var outbox = Outbox();
        _database.Dispose();

        await outbox.PostAsync(First, CancellationToken.None);
        await outbox.StopAsync(CancellationToken.None);

        await _transport.Received(1).SendAsync(First, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Posting_returns_before_the_email_is_delivered()
    {
        var release = new TaskCompletionSource();
        _transport.SendAsync(Arg.Any<EmailMessage>(), Arg.Any<CancellationToken>()).Returns(_ => release.Task);
        using var outbox = Outbox();
        await outbox.StartAsync(CancellationToken.None);

        var post = outbox.PostAsync(First, CancellationToken.None);

        Assert.IsTrue(post.IsCompletedSuccessfully, "the request must not wait for SMTP");
        await WaitForSendsAsync(1);
        await _transport.Received(1).SendAsync(First, Arg.Any<CancellationToken>());
        release.SetResult();
        await outbox.StopAsync(CancellationToken.None);
    }

    [TestMethod]
    public async Task A_failing_send_is_logged_and_does_not_stop_the_others()
    {
        _transport.SendAsync(First, Arg.Any<CancellationToken>()).ThrowsAsync(new InvalidOperationException("smtp down"));
        using var outbox = Outbox();
        await outbox.StartAsync(CancellationToken.None);

        await outbox.PostAsync(First, CancellationToken.None);
        await outbox.PostAsync(Second, CancellationToken.None);
        await WaitForSendsAsync(2);

        await _transport.Received(1).SendAsync(Second, Arg.Any<CancellationToken>());
        await outbox.StopAsync(CancellationToken.None);
    }

    [TestMethod]
    public async Task Messages_still_waiting_are_sent_when_the_api_stops()
    {
        using var outbox = Outbox();

        await outbox.PostAsync(First, CancellationToken.None);
        await outbox.PostAsync(Second, CancellationToken.None);
        await outbox.StopAsync(CancellationToken.None);

        await _transport.Received(1).SendAsync(First, Arg.Any<CancellationToken>());
        await _transport.Received(1).SendAsync(Second, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Pickup_directory_transport_writes_an_eml_file()
    {
        var folder = Path.Combine(Path.GetTempPath(), $"emails-{Guid.NewGuid():N}");
        try
        {
            var transport = new PickupDirectoryEmailService(new EmailConfig
            {
                DeliveryMethod = EmailDeliveryMethod.PickupDirectory,
                PickupDirectory = folder,
                SenderAddress = "no-reply@family-vault.local",
            });

            await transport.SendAsync(EmailTemplates.ConfirmEmail("ana@example.com", new Uri("https://app.test/confirm?t=1")), CancellationToken.None);

            var file = Directory.GetFiles(folder, "*.eml").Single();
            var content = await File.ReadAllTextAsync(file);
            StringAssert.Contains(content, "To: ana@example.com");
            StringAssert.Contains(content, "Confirm your email address");
        }
        finally
        {
            if (Directory.Exists(folder))
                Directory.Delete(folder, recursive: true);
        }
    }
}