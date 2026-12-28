using Cortex.Mediator.Commands;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Mediator.RequestBehaviors;

public class CommandCurrentUserBehavior<TRequest, TResponse>(ICurrentUserService currentUserService) : ICommandPipelineBehavior<TRequest, TResponse> where TRequest : ICommand<TResponse>
{
    public async Task<TResponse> Handle(TRequest command, CommandHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        if (command is BaseCommand<TResponse> baseCommand)
            baseCommand.SetExecutingUser(await currentUserService.GetAsync());

        return await next();
    }
}