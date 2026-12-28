using Microsoft.Extensions.DependencyInjection;
using System.Reflection;
using VanaCosmin.Family.Common;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.BackgroundJobs;
using VanaCosmin.Family.Infrastructure.Services.Email;

namespace VanaCosmin.Family.Infrastructure.Bootstrap;

public static class ServiceBuilderExtensions
{
    public static void RegisterInfrastructureServices(this IServiceCollection services)
    {
        services
            .Scan(scan => scan
            .FromAssemblies(Assembly.GetExecutingAssembly())
            .AddClasses(t => t.WithAttribute<MapServiceDependency>())
            .AsImplementedInterfaces()
            .WithScopedLifetime());

        services.AddHostedService<MaintenanceHostedService>();
        services.AddHostedService<VaultAccessExpiryHostedService>();
    }

    public static void RegisterEmail(this IServiceCollection services, EmailConfig emailConfig)
    {
        emailConfig.Validate();
        services.AddSingleton(emailConfig);

        if (emailConfig.DeliveryMethod == EmailDeliveryMethod.PickupDirectory)
            services.AddSingleton<IEmailTransport, PickupDirectoryEmailService>();
        else
            services.AddSingleton<IEmailTransport, SmtpEmailService>();

        services.AddSingleton<BackgroundEmailOutbox>();
        services.AddSingleton<IEmailOutbox>(provider => provider.GetRequiredService<BackgroundEmailOutbox>());
        services.AddHostedService(provider => provider.GetRequiredService<BackgroundEmailOutbox>());
    }
}