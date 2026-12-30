using Azure.Identity;
using Azure.Security.KeyVault.Secrets;
using Microsoft.Extensions.DependencyInjection;
using System.Reflection;
using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.BackgroundJobs;
using VanaCosmin.Family.Infrastructure.Services.Email;
using VanaCosmin.Family.Infrastructure.Services.ServerKey;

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

        services.AddScoped<IMaintenanceJob, LogRetentionJob>();
        services.AddHostedService<ServerKeyStartupCheck>();
        services.AddHostedService<MaintenanceHostedService>();
        services.AddHostedService<VaultAccessExpiryHostedService>();
    }

    public static void RegisterServerKey(this IServiceCollection services, ServerKeyConfig config)
    {
        config.Validate();
        services.AddSingleton(config);

        if (config.UsesKeyVault)
        {
            services.AddSingleton(new SecretClient(new Uri(config.KeyVaultUri), new DefaultAzureCredential()));
            services.AddSingleton<IServerKeyProvider, KeyVaultServerKeyProvider>();
        }
        else
        {
            services.AddSingleton<IServerKeyProvider, ConfigurationServerKeyProvider>();
        }
    }

    public static void RegisterEmail(this IServiceCollection services, EmailConfig emailConfig)
    {
        emailConfig.Validate();
        services.AddSingleton(emailConfig);

        if (emailConfig.DeliveryMethod == EmailDeliveryMethod.PickupDirectory)
            services.AddSingleton<IEmailTransport, PickupDirectoryEmailService>();
        else
            services.AddSingleton<IEmailTransport, SmtpEmailService>();

        services.AddSingleton<DailyEmailCounter>();
        services.AddSingleton<BackgroundEmailOutbox>();
        services.AddSingleton<IEmailOutbox>(provider => provider.GetRequiredService<BackgroundEmailOutbox>());
        services.AddHostedService(provider => provider.GetRequiredService<BackgroundEmailOutbox>());
    }
}