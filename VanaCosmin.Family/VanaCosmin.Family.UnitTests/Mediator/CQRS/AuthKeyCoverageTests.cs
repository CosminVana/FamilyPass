using Cortex.Mediator.Commands;
using Microsoft.Extensions.DependencyInjection;
using System.Reflection;
using VanaCosmin.Family.Application.Bootstrap;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Mediator.RequestBehaviors;

namespace VanaCosmin.Family.UnitTests.Mediator.CQRS;

[TestClass]
public sealed class AuthKeyCoverageTests
{
    private static readonly string[] ExpectedExempt =
    [
        "ChangePasswordCommand",
        "ConfirmEmailCommand",
        "DeleteAccountCommand",
        "ForgotPasswordCommand",
        "RefreshSessionCommand",
        "ResendEmailConfirmationCommand",
        "ResetPasswordCommand",
        "StepUpCommand",
        "UserLoginCommand",
        "UserLogoutCommand",
        "UserRegistrationCommand",
    ];

    private static readonly Assembly ApplicationAssembly = typeof(BaseCommand<>).Assembly;

    private static Type[] CommandTypes() =>
    [
        .. ApplicationAssembly.GetTypes().Where(t =>
            t is { IsAbstract: false, IsClass: true }
            && t.GetInterfaces().Any(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(ICommand<>))),
    ];

    private static bool IsExempt(Type type) => type.IsDefined(typeof(AuthKeyExemptAttribute), inherit: true);

    [TestMethod]
    public void There_are_commands_to_check() => Assert.IsNotEmpty(CommandTypes());

    [TestMethod]
    public void Every_command_derives_from_BaseCommand_so_it_is_covered_by_default()
    {
        var uncovered = CommandTypes().Where(t => !typeof(IRequiresAuthKey).IsAssignableFrom(t)).Select(t => t.Name).ToArray();

        CollectionAssert.AreEqual(Array.Empty<string>(), uncovered,
            "Commands must derive from BaseCommand<T> (which requires the auth key) or the check is skipped.");
    }

    [TestMethod]
    public void BaseCommand_requires_the_auth_key() =>
        Assert.IsTrue(typeof(IRequiresAuthKey).IsAssignableFrom(typeof(BaseCommand<CommandResponse>)));

    [TestMethod]
    public void Only_the_commands_on_the_allow_list_are_exempt()
    {
        var exempt = CommandTypes().Where(IsExempt).Select(t => t.Name).Order().ToArray();

        CollectionAssert.AreEqual(ExpectedExempt, exempt,
            "The auth-key allow-list changed. Adding a command to it is a security decision: update SECURITY-GUIDE.md and this test together.");
    }

    [TestMethod]
    public void The_check_is_registered_after_the_current_user_and_before_validation()
    {
        var services = new ServiceCollection();
        services.RegisterApplicationServices();

        var behaviors = services
            .Where(d => d.ServiceType == typeof(ICommandPipelineBehavior<,>))
            .Select(d => d.ImplementationType)
            .ToList();

        var current = behaviors.IndexOf(typeof(CommandCurrentUserBehavior<,>));
        var authKey = behaviors.IndexOf(typeof(CommandAuthKeyBehavior<,>));
        var validation = behaviors.IndexOf(typeof(CommandValidationBehavior<,>));
        Assert.IsGreaterThanOrEqualTo(0, authKey, "CommandAuthKeyBehavior is not registered.");
        Assert.IsLessThan(authKey, current);
        Assert.IsLessThan(validation, authKey);
    }
}