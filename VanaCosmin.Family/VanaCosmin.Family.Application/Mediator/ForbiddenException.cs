namespace VanaCosmin.Family.Application.Mediator;

public sealed class ForbiddenException() : Exception(DefaultMessage)
{
    public const string DefaultMessage = "You don't have permission to do this in this vault.";

    public const string ErrorKey = "Permission";
}