using Microsoft.Extensions.Logging.Abstractions;
using NSubstitute;
using NSubstitute.ExceptionExtensions;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.Services.Email;

namespace VanaCosmin.Family.UnitTests.Infrastructure.Services.Email;

[TestClass]
public class EmailServiceTests
{
    private static readonly EmailMessage First = new("a@example.com", "First", "text", "<p>html</p>");
    private static readonly EmailMessage Second = new("b@example.com", "Second", "text", "<p>html</p>");

    private readonly IEmailTransport _transport = Substitute.For<IEmailTransport>();
    private readonly IEmailOutbox _outbox = Substitute.For<IEmailOutbox>();

    private EmailService Service() => new(_outbox);

    private BackgroundEmailOutbox Outbox() => new(_transport, NullLogger<BackgroundEmailOutbox>.Instance);

    private async Task WaitForSendsAsync(int count)
    {
        for (var i = 0; i < 200 && _transport.ReceivedCalls().Count() < count; i++)
            await Task.Delay(10);
    }

    [TestMethod]
    public async Task Queued_messages_are_released_only_when_flushed_and_only_once()
    {
        var service = Service();
        service.Enqueue(First);
        service.Enqueue(Second);

        await _outbox.DidNotReceiveWithAnyArgs().PostAsync(default!, default);
        await service.SendQueuedAsync(CancellationToken.None);
        await service.SendQueuedAsync(CancellationToken.None);

        await _outbox.Received(1).PostAsync(First, Arg.Any<CancellationToken>());
        await _outbox.Received(1).PostAsync(Second, Arg.Any<CancellationToken>());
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