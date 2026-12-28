using System.Net;
using System.Net.Mail;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Infrastructure.Services.Email;

public class SmtpEmailService(EmailConfig config) : IEmailTransport
{
    public async Task SendAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        using var mail = MailMessageFactory.Create(config, message);
        using var client = new SmtpClient(config.Host, config.Port)
        {
            EnableSsl = config.EnableSsl,
            DeliveryMethod = SmtpDeliveryMethod.Network,
        };

        if (!string.IsNullOrEmpty(config.UserName))
            client.Credentials = new NetworkCredential(config.UserName, config.Password);

        await client.SendMailAsync(mail, cancellationToken);
    }
}