using Cortex.Mediator.Commands;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.UnitTests.Mediator.CQRS;

[TestClass]
public sealed class SendsEmailCoverageTests
{
    private static readonly string[] LimitedPerIpAndEmailInstead =
    [
        "ForgotPasswordCommand",
        "RefreshSessionCommand",
        "ResendEmailConfirmationCommand",
        "ResetPasswordCommand",
        "UserLoginCommand",
        "UserRegistrationCommand",
    ];

    private static Type? CommandOf(Type handler) => handler.GetInterfaces()
        .Where(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(ICommandHandler<,>))
        .Select(i => i.GetGenericArguments()[0])
        .FirstOrDefault();

    private static bool CanSendEmail(Type handler) => handler.GetConstructors()
        .SelectMany(c => c.GetParameters())
        .Any(p => p.ParameterType == typeof(IEmailService) || p.ParameterType == typeof(EmailConfirmationService));

    [TestMethod]
    public void Every_command_that_can_send_email_has_a_limit_per_user()
    {
        var unlimited = typeof(BaseCommand<>).Assembly.GetTypes()
            .Where(t => t is { IsAbstract: false, IsClass: true, IsGenericTypeDefinition: false } && CanSendEmail(t))
            .Select(CommandOf)
            .OfType<Type>()
            .Where(c => !c.IsDefined(typeof(SendsEmailAttribute), inherit: true))
            .Select(c => c.Name)
            .Order(StringComparer.Ordinal)
            .ToArray();

        CollectionAssert.AreEqual(LimitedPerIpAndEmailInstead, unlimited, "These commands need [SendsEmail].");
    }
}