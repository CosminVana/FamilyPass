using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common;

namespace VanaCosmin.Family.Infrastructure.Services.Email;

[MapServiceDependency(nameof(EmailService))]
public class EmailService(IEmailOutbox outbox) : IEmailService
{
    private readonly List<EmailMessage> _queue = [];

    public void Enqueue(EmailMessage message) => _queue.Add(message);

    public void DiscardQueued() => _queue.Clear();

    public async Task SendQueuedAsync(CancellationToken cancellationToken)
    {
        var messages = _queue.ToArray();
        _queue.Clear();

        foreach (var message in messages)
            await outbox.PostAsync(message, cancellationToken);
    }
}