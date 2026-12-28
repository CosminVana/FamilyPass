using Cortex.Mediator.Commands;
using Microsoft.Extensions.DependencyInjection;
using System.Security.Claims;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Bootstrap;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Mediator.RequestBehaviors;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Mediator.RequestBehaviors;

[TestClass]
public sealed class CommandStepUpBehaviorTests
{
    private readonly TestTimeProvider _time = new();
    private readonly JwtConfig _jwt = TestConfigs.Jwt();
    private bool _nextCalled;

    private static Claim StepUpClaim(DateTime at) =>
        new(TokenService.StepUpClaimType, new DateTimeOffset(at, TimeSpan.Zero).ToUnixTimeSeconds().ToString());

    private Task<CommandResponse> RunAsync<TCommand>(TCommand command, bool signedIn = true, params Claim[] claims)
        where TCommand : BaseCommand<CommandResponse>
    {
        if (signedIn)
            command.SetExecutingUser(TestCurrentUser.Create(Guid.NewGuid(), "ana@example.com", claims));

        return new CommandStepUpBehavior<TCommand, CommandResponse>(_jwt, _time).Handle(command, () =>
        {
            _nextCalled = true;
            return Task.FromResult(CommandResponse.Ok());
        }, CancellationToken.None);
    }

    private DateTime Now => _time.GetUtcNow().UtcDateTime;

    [TestMethod]
    public async Task A_fresh_claim_lets_the_command_through()
    {
        await RunAsync(new TestStepUpCommand(), claims: StepUpClaim(Now.AddMinutes(-4)));

        Assert.IsTrue(_nextCalled);
    }

    [TestMethod]
    public async Task A_claim_exactly_at_the_limit_is_still_fresh()
    {
        await RunAsync(new TestStepUpCommand(), claims: StepUpClaim(Now.AddMinutes(-_jwt.StepUpMinutes)));

        Assert.IsTrue(_nextCalled);
    }

    [TestMethod]
    public async Task A_missing_claim_is_refused()
    {
        await Assert.ThrowsAsync<StepUpRequiredException>(() => RunAsync(new TestStepUpCommand()));

        Assert.IsFalse(_nextCalled);
    }

    [TestMethod]
    public async Task An_expired_claim_is_refused()
    {
        await Assert.ThrowsAsync<StepUpRequiredException>(
            () => RunAsync(new TestStepUpCommand(), claims: StepUpClaim(Now.AddMinutes(-_jwt.StepUpMinutes).AddSeconds(-1))));

        Assert.IsFalse(_nextCalled);
    }

    [TestMethod]
    public async Task A_claim_from_the_far_future_is_refused()
    {
        await Assert.ThrowsAsync<StepUpRequiredException>(
            () => RunAsync(new TestStepUpCommand(), claims: StepUpClaim(Now.AddMinutes(10))));
    }

    [TestMethod]
    public async Task A_malformed_claim_is_refused()
    {
        await Assert.ThrowsAsync<StepUpRequiredException>(
            () => RunAsync(new TestStepUpCommand(), claims: new Claim(TokenService.StepUpClaimType, "yesterday")));
    }

    [TestMethod]
    public async Task The_window_follows_the_configuration()
    {
        _jwt.StepUpMinutes = 1;

        await Assert.ThrowsAsync<StepUpRequiredException>(
            () => RunAsync(new TestStepUpCommand(), claims: StepUpClaim(Now.AddMinutes(-2))));
    }

    [TestMethod]
    public async Task A_marked_command_without_a_signed_in_user_is_unauthorized()
    {
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => RunAsync(new TestStepUpCommand(), signedIn: false));
    }

    [TestMethod]
    public async Task Unmarked_commands_are_not_checked()
    {
        await RunAsync(new TestStateChangingCommand());

        Assert.IsTrue(_nextCalled);
    }

    [TestMethod]
    public void The_check_is_registered_after_the_current_user_and_before_the_auth_key()
    {
        var services = new ServiceCollection();
        services.RegisterApplicationServices();

        var behaviors = services
            .Where(d => d.ServiceType == typeof(ICommandPipelineBehavior<,>))
            .Select(d => d.ImplementationType)
            .ToList();

        var stepUp = behaviors.IndexOf(typeof(CommandStepUpBehavior<,>));
        Assert.IsGreaterThanOrEqualTo(0, stepUp, "CommandStepUpBehavior is not registered.");
        Assert.IsLessThan(stepUp, behaviors.IndexOf(typeof(CommandCurrentUserBehavior<,>)));
        Assert.IsLessThan(behaviors.IndexOf(typeof(CommandAuthKeyBehavior<,>)), stepUp);
    }
}