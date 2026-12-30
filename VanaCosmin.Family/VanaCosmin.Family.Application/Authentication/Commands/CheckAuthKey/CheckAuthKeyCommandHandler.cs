using Cortex.Mediator.Commands;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.Application.Authentication.Commands.CheckAuthKey;

public class CheckAuthKeyCommandHandler : ICommandHandler<CheckAuthKeyCommand, CommandResponse>
{
    public Task<CommandResponse> Handle(CheckAuthKeyCommand request, CancellationToken cancellationToken) =>
        Task.FromResult(CommandResponse.Ok());
}