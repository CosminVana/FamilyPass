using Cortex.Mediator.Commands;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public sealed class TestStateChangingCommand : BaseCommand<CommandResponse>;

public sealed class TestStateChangingCommandHandler : ICommandHandler<TestStateChangingCommand, CommandResponse>
{
    public Task<CommandResponse> Handle(TestStateChangingCommand request, CancellationToken cancellationToken) =>
        Task.FromResult(CommandResponse.Ok());
}

[RequiresStepUp]
public sealed class TestStepUpCommand : BaseCommand<CommandResponse>;

public sealed class TestStepUpCommandHandler : ICommandHandler<TestStepUpCommand, CommandResponse>
{
    public Task<CommandResponse> Handle(TestStepUpCommand request, CancellationToken cancellationToken) =>
        Task.FromResult(CommandResponse.Ok());
}

[AuthKeyExempt]
public sealed class TestExemptCommand : BaseCommand<CommandResponse>;

public sealed class TestExemptCommandHandler : ICommandHandler<TestExemptCommand, CommandResponse>
{
    public Task<CommandResponse> Handle(TestExemptCommand request, CancellationToken cancellationToken) =>
        Task.FromResult(CommandResponse.Ok());
}