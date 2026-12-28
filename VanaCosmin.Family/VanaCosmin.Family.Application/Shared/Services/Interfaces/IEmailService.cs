using VanaCosmin.Family.Application.Shared.Email;

namespace VanaCosmin.Family.Application.Shared.Services.Interfaces;

public interface IEmailService
{
    void Enqueue(EmailMessage message);

    Task SendQueuedAsync(CancellationToken cancellationToken);
}