using Cortex.Mediator.Commands;
using System.Reflection;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;

namespace VanaCosmin.Family.Application.Mediator.RequestBehaviors;

public class CommandEmailLimitBehavior<TRequest, TResponse>(EmailLimiter limiter)
    : ICommandPipelineBehavior<TRequest, TResponse> where TRequest : ICommand<TResponse>
{
    public async Task<TResponse> Handle(TRequest command, CommandHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        if (command.GetType().GetCustomAttribute<SendsEmailAttribute>() is not { } sendsEmail)
            return await next();

        var userId = (command as BaseCommand<TResponse>)?.User.RequireUserId()
            ?? throw new UnauthorizedAccessException("Sign in to continue.");
        if (await limiter.TakeAsync(sendsEmail.Kind, command.GetType().Name, userId, cancellationToken) is { } retryAfter)
            throw new TooManyRequestsException(retryAfter);

        return await next();
    }
}