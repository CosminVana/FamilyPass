using VanaCosmin.Family.Application.Shared.Email;

namespace VanaCosmin.Family.Application.Shared.Services.Interfaces;

public interface IEmailService
{
    void Enqueue(EmailMessage message);

    void DiscardQueued();

    Task SendQueuedAsync(CancellationToken cancellationToken);
}