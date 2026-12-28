using VanaCosmin.Family.Application.Shared.Email;

namespace VanaCosmin.Family.Infrastructure.Services.Email;

public interface IEmailOutbox
{
    Task PostAsync(EmailMessage message, CancellationToken cancellationToken);
}