using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Maintenance;

namespace VanaCosmin.Family.Infrastructure.BackgroundJobs;

public class VaultAccessExpiryHostedService(
    IServiceScopeFactory scopeFactory,
    TimeProvider timeProvider,
    ILogger<VaultAccessExpiryHostedService> logger) : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(5);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            using var timer = new PeriodicTimer(Interval, timeProvider);
            while (await timer.WaitForNextTickAsync(stoppingToken))
                await RunOnceAsync(stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    public async Task RunOnceAsync(CancellationToken cancellationToken)
    {
        try
        {
            using var scope = scopeFactory.CreateScope();
            var removed = await scope.ServiceProvider.GetRequiredService<VaultAccessExpiryJob>().RunAsync(cancellationToken);
            await scope.ServiceProvider.GetRequiredService<IEmailService>().SendQueuedAsync(cancellationToken);
            if (removed > 0)
                logger.LogInformation("Vault access expiry removed {Count} memberships.", removed);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogError(exception, "Vault access expiry failed.");
        }
    }
}