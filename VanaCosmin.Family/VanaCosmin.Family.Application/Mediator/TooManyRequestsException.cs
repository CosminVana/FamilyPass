namespace VanaCosmin.Family.Application.Mediator;

public sealed class TooManyRequestsException(TimeSpan retryAfter) : Exception(DefaultMessage)
{
    public const string DefaultMessage = "Too many requests. Try again later.";

    public TimeSpan RetryAfter { get; } = retryAfter;
}