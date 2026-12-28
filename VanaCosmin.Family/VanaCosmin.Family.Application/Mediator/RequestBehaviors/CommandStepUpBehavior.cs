using Cortex.Mediator.Commands;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Application.Mediator.RequestBehaviors;

public class CommandStepUpBehavior<TRequest, TResponse>(JwtConfig jwtConfig, TimeProvider timeProvider)
    : ICommandPipelineBehavior<TRequest, TResponse> where TRequest : ICommand<TResponse>
{
    private static readonly TimeSpan ClockSkew = TimeSpan.FromSeconds(30);

    public async Task<TResponse> Handle(TRequest command, CommandHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        if (!command.GetType().IsDefined(typeof(RequiresStepUpAttribute), inherit: true))
            return await next();

        if (command is not BaseCommand<TResponse> { User: { } user })
            throw new UnauthorizedAccessException("Sign in to continue.");

        var stepUpAt = TokenService.GetStepUpAt(user.Principal);
        var age = timeProvider.GetUtcNow().UtcDateTime - stepUpAt;
        if (age is null || age < -ClockSkew || age > TimeSpan.FromMinutes(jwtConfig.StepUpMinutes))
            throw new StepUpRequiredException();

        return await next();
    }
}