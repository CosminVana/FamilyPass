namespace VanaCosmin.Family.Application.Shared.Email;

public sealed record EmailMessage(string To, string Subject, string TextBody, string HtmlBody);