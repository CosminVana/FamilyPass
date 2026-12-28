using VanaCosmin.Family.Application.Shared.Email;

namespace VanaCosmin.Family.Infrastructure.Services.Email;

public interface IEmailTransport
{
    Task SendAsync(EmailMessage message, CancellationToken cancellationToken);
}