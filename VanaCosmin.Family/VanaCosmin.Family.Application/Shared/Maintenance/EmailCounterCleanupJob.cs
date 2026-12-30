using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Shared.Maintenance;

public class EmailCounterCleanupJob(IApplicationDbContext applicationDbContext, TimeProvider timeProvider) : IMaintenanceJob
{
    public string Name => "Email counter clean-up";

    public async Task RunAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().UtcDateTime;

        await applicationDbContext.EmailCounters
            .Where(c => c.EndsAt <= now)
            .ExecuteDeleteAsync(cancellationToken);
    }
}