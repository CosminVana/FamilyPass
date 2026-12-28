using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Infrastructure.Services.Email;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public sealed class ImmediateEmailOutbox(IEmailTransport transport) : IEmailOutbox
{
    public Task PostAsync(EmailMessage message, CancellationToken cancellationToken) =>
        transport.SendAsync(message, cancellationToken);
}