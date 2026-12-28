using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Infrastructure.BackgroundJobs;

public class MaintenanceHostedService(
    IServiceScopeFactory scopeFactory,
    TimeProvider timeProvider,
    ILogger<MaintenanceHostedService> logger) : BackgroundService
{
    public static readonly TimeSpan StartupDelay = TimeSpan.FromMinutes(1);
    public static readonly TimeSpan Interval = TimeSpan.FromDays(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(StartupDelay, timeProvider, stoppingToken);

            using var timer = new PeriodicTimer(Interval, timeProvider);
            do
            {
                await RunAllAsync(stoppingToken);
            }
            while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    public async Task RunAllAsync(CancellationToken cancellationToken)
    {
        string[] jobNames;
        using (var scope = scopeFactory.CreateScope())
        {
            jobNames = [.. scope.ServiceProvider.GetServices<IMaintenanceJob>().Select(j => j.Name)];
        }

        foreach (var name in jobNames)
        {
            using var scope = scopeFactory.CreateScope();
            var job = scope.ServiceProvider.GetServices<IMaintenanceJob>().First(j => j.Name == name);

            try
            {
                await job.RunAsync(cancellationToken);
                await scope.ServiceProvider.GetRequiredService<IEmailService>().SendQueuedAsync(cancellationToken);
                logger.LogInformation("Maintenance job {Job} completed.", name);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                logger.LogError(exception, "Maintenance job {Job} failed.", name);
            }
        }
    }
}