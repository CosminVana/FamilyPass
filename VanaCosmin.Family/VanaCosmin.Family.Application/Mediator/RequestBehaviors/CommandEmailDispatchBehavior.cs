using Cortex.Mediator.Commands;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Mediator.RequestBehaviors;

public class CommandEmailDispatchBehavior<TRequest, TResponse>(IEmailService emailService)
    : ICommandPipelineBehavior<TRequest, TResponse> where TRequest : ICommand<TResponse>
{
    public async Task<TResponse> Handle(TRequest command, CommandHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        var response = await next();

        await emailService.SendQueuedAsync(cancellationToken);

        return response;
    }
}