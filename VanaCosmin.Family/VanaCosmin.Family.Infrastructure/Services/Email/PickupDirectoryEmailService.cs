using System.Net.Mail;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Infrastructure.Services.Email;

public class PickupDirectoryEmailService(EmailConfig config) : IEmailTransport
{
    public async Task SendAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        Directory.CreateDirectory(config.PickupDirectory);

        using var mail = MailMessageFactory.Create(config, message);
        using var client = new SmtpClient
        {
            DeliveryMethod = SmtpDeliveryMethod.SpecifiedPickupDirectory,
            PickupDirectoryLocation = config.PickupDirectory,
        };

        await client.SendMailAsync(mail, cancellationToken);
    }
}