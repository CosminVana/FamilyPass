using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Infrastructure.Services.Email;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public sealed class ImmediateEmailOutbox(IEmailTransport transport, DailyEmailCounter counter) : IEmailOutbox
{
    public async Task PostAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        counter.AddQueued();
        await counter.SaveAsync();
        await transport.SendAsync(message, cancellationToken);
    }
}