using Cortex.Mediator.Commands;
using NSubstitute;
using VanaCosmin.Family.Application.Mediator.RequestBehaviors;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.UnitTests.Mediator.RequestBehaviors;

[TestClass]
public class CommandEmailDispatchBehaviorTests
{
    public sealed class SampleCommand : ICommand<string>;

    private readonly IEmailService _emailService = Substitute.For<IEmailService>();

    [TestMethod]
    public async Task Sends_queued_emails_after_the_handler_returned()
    {
        var calls = new List<string>();
        _emailService.When(e => e.SendQueuedAsync(Arg.Any<CancellationToken>())).Do(_ => calls.Add("send"));
        var behavior = new CommandEmailDispatchBehavior<SampleCommand, string>(_emailService);

        var result = await behavior.Handle(new SampleCommand(), () =>
        {
            calls.Add("handler (commits)");
            return Task.FromResult("ok");
        }, CancellationToken.None);

        Assert.AreEqual("ok", result);
        CollectionAssert.AreEqual(new[] { "handler (commits)", "send" }, calls);
    }

    [TestMethod]
    public async Task Sends_nothing_when_the_handler_throws()
    {
        var behavior = new CommandEmailDispatchBehavior<SampleCommand, string>(_emailService);

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            behavior.Handle(new SampleCommand(), () => throw new InvalidOperationException("rolled back"), CancellationToken.None));

        await _emailService.DidNotReceive().SendQueuedAsync(Arg.Any<CancellationToken>());
    }
}