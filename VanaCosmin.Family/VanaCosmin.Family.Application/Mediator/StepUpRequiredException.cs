namespace VanaCosmin.Family.Application.Mediator;

public sealed class StepUpRequiredException() : Exception(DefaultMessage)
{
    public const string DefaultMessage = "Confirm your login password to continue.";

    public const string ErrorKey = "StepUpRequired";
}