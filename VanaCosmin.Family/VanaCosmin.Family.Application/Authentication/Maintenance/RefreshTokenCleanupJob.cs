using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Authentication.Maintenance;

public class RefreshTokenCleanupJob(IApplicationDbContext applicationDbContext, TimeProvider timeProvider) : IMaintenanceJob
{
    public const int RetentionDays = 30;

    public string Name => "Refresh token cleanup";

    public async Task RunAsync(CancellationToken cancellationToken) => await PurgeAsync(cancellationToken);

    public Task<int> PurgeAsync(CancellationToken cancellationToken)
    {
        var cutoff = timeProvider.GetUtcNow().UtcDateTime.AddDays(-RetentionDays);

        return applicationDbContext.RefreshTokens
            .Where(t => t.ExpiresAt < cutoff || t.RevokedAt < cutoff)
            .ExecuteDeleteAsync(cancellationToken);
    }
}