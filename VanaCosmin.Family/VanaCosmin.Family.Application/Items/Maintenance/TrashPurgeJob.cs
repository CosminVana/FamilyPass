using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Application.Items.Maintenance;

public class TrashPurgeJob(IApplicationDbContext applicationDbContext, ItemsConfig itemsConfig, TimeProvider timeProvider)
    : IMaintenanceJob
{
    public string Name => "Trash purge";

    public async Task RunAsync(CancellationToken cancellationToken) => await PurgeAsync(cancellationToken);

    public Task<int> PurgeAsync(CancellationToken cancellationToken)
    {
        var cutoff = timeProvider.GetUtcNow().UtcDateTime.AddDays(-itemsConfig.TrashRetentionDays);

        return applicationDbContext.Items
            .Where(i => i.DeletedAt != null && i.DeletedAt < cutoff)
            .ExecuteDeleteAsync(cancellationToken);
    }
}