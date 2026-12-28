using Microsoft.Extensions.Diagnostics.HealthChecks;
using VanaCosmin.Family.Persistence;

namespace VanaCosmin.Family.Api.Initialization;

public static class HealthInitialization
{
    public const string Path = "/health";

    public static void ConfigureHealthChecks(this WebApplicationBuilder builder) =>
        builder.Services.AddHealthChecks().AddCheck<DatabaseHealthCheck>("database");

    public static void MapHealth(this WebApplication app) => app.MapHealthChecks(Path);
}

public sealed class DatabaseHealthCheck(ApplicationDbContext context, ILogger<DatabaseHealthCheck> logger) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext healthContext, CancellationToken cancellationToken = default)
    {
        try
        {
            return await context.Database.CanConnectAsync(cancellationToken)
                ? HealthCheckResult.Healthy()
                : HealthCheckResult.Unhealthy();
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogWarning(exception, "Health check: the database is unreachable");
            return HealthCheckResult.Unhealthy();
        }
    }
}