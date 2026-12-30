using Cortex.Mediator.Commands;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.UnitTests.Mediator.CQRS;

[TestClass]
public sealed class StepUpCoverageTests
{
    private static readonly string[] MustRequireStepUp =
    [
        "ChangeMasterPasswordCommand",
        "DeleteAccountCommand",
        "DeleteUserCommand",
        "RequestEmailChangeCommand",
        "RotateAccountKeysCommand",
        "TransferFamilyOwnershipCommand",
    ];

    private static Type[] CommandTypes() =>
    [
        .. typeof(BaseCommand<>).Assembly.GetTypes().Where(t =>
            t is { IsAbstract: false, IsClass: true }
            && t.GetInterfaces().Any(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(ICommand<>))),
    ];

    private static bool RequiresStepUp(Type type) => type.IsDefined(typeof(RequiresStepUpAttribute), inherit: true);

    [TestMethod]
    public void Every_listed_command_that_exists_carries_the_marker()
    {
        var missing = CommandTypes().Where(t => MustRequireStepUp.Contains(t.Name) && !RequiresStepUp(t)).Select(t => t.Name).ToArray();

        CollectionAssert.AreEqual(Array.Empty<string>(), missing, "These commands need [RequiresStepUp].");
    }

    [TestMethod]
    public void Only_the_listed_commands_carry_the_marker()
    {
        var unlisted = CommandTypes().Where(t => RequiresStepUp(t) && !MustRequireStepUp.Contains(t.Name)).Select(t => t.Name).ToArray();

        CollectionAssert.AreEqual(Array.Empty<string>(), unlisted,
            "Add the command to MustRequireStepUp in this test (and to the list in SECURITY-GUIDE.md if it is a new kind of action).");
    }
}