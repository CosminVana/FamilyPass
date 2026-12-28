using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Infrastructure.Services.Email;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public sealed class RecordingEmailTransport(IEmailTransport inner, ConcurrentQueue<EmailMessage> sent) : IEmailTransport
{
    public async Task SendAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        sent.Enqueue(message);
        await inner.SendAsync(message, cancellationToken);
    }
}

public static partial class EmailMessageExtensions
{
    public static Uri Link(this EmailMessage message) => new(LinkPattern().Match(message.TextBody).Value);

    [GeneratedRegex(@"https?://\S+")]
    private static partial Regex LinkPattern();
}