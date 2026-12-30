using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.Bootstrap;
using VanaCosmin.Family.Infrastructure.Services.Email;

namespace VanaCosmin.Family.UnitTests.Infrastructure.Bootstrap;

[TestClass]
public class EmailRegistrationTests
{
    private static IEmailTransport Resolve(EmailConfig config)
    {
        var services = new ServiceCollection();
        services.RegisterEmail(config);
        return services.BuildServiceProvider().GetRequiredService<IEmailTransport>();
    }

    [TestMethod]
    public void Pickup_directory_config_selects_the_pickup_transport()
    {
        var transport = Resolve(new EmailConfig
        {
            DeliveryMethod = EmailDeliveryMethod.PickupDirectory,
            SenderAddress = "no-reply@example.com",
            PickupDirectory = "emails",
        });

        Assert.IsInstanceOfType<PickupDirectoryEmailService>(transport);
    }

    [TestMethod]
    public void Emails_are_delivered_by_one_background_outbox()
    {
        var services = new ServiceCollection().AddLogging();
        services.RegisterEmail(new EmailConfig
        {
            DeliveryMethod = EmailDeliveryMethod.PickupDirectory,
            SenderAddress = "no-reply@example.com",
            PickupDirectory = "emails",
        });
        services.AddSingleton(new EmailLimitsConfig());
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<EmailLimiter>();
        using var provider = services.BuildServiceProvider();

        var outbox = provider.GetRequiredService<IEmailOutbox>();
        Assert.IsInstanceOfType<BackgroundEmailOutbox>(outbox);
        Assert.AreSame(outbox, provider.GetServices<IHostedService>().OfType<BackgroundEmailOutbox>().Single());
    }

    [TestMethod]
    public void Smtp_config_selects_the_smtp_transport()
    {
        var transport = Resolve(new EmailConfig
        {
            DeliveryMethod = EmailDeliveryMethod.Smtp,
            SenderAddress = "no-reply@example.com",
            Host = "smtp.example.com",
        });

        Assert.IsInstanceOfType<SmtpEmailService>(transport);
    }

    [TestMethod]
    public void Incomplete_config_fails_at_registration()
    {
        Assert.ThrowsExactly<InvalidOperationException>(() => Resolve(new EmailConfig { SenderAddress = "x@example.com" }));
        Assert.ThrowsExactly<InvalidOperationException>(() => Resolve(new EmailConfig { Host = "smtp.example.com" }));
    }
}