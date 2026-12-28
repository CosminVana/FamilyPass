using System.Net.Mail;
using System.Net.Mime;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Infrastructure.Services.Email;

internal static class MailMessageFactory
{
    public static MailMessage Create(EmailConfig config, EmailMessage message)
    {
        var mail = new MailMessage
        {
            From = new MailAddress(config.SenderAddress, config.SenderName),
            Subject = message.Subject,
            Body = message.TextBody,
            IsBodyHtml = false,
        };
        mail.To.Add(message.To);
        mail.AlternateViews.Add(AlternateView.CreateAlternateViewFromString(message.HtmlBody, null, MediaTypeNames.Text.Html));
        return mail;
    }
}