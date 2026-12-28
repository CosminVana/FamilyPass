namespace VanaCosmin.Family.Application.Mediator;

public sealed class AuthKeyException() : Exception(DefaultMessage)
{
    public const string DefaultMessage = "This change needs your master password. Unlock your vault and try again.";

    public const string ErrorKey = "AuthKey";
}