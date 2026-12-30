namespace VanaCosmin.Family.Application.Mediator.CQRS;

public enum EmailKind
{
    Notification,
    Invitation,
    EmailChange,
}

[AttributeUsage(AttributeTargets.Class, Inherited = true)]
public sealed class SendsEmailAttribute(EmailKind kind) : Attribute
{
    public EmailKind Kind { get; } = kind;
}