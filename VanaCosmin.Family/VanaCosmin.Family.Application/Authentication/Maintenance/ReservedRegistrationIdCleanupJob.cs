using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Authentication.Maintenance;

public class ReservedRegistrationIdCleanupJob(IApplicationDbContext applicationDbContext, TimeProvider timeProvider) : IMaintenanceJob
{
    public string Name => "Reserved registration ID clean-up";

    public async Task RunAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().UtcDateTime;

        await applicationDbContext.ReservedRegistrationIds
            .Where(r => r.ExpiresAt <= now)
            .ExecuteDeleteAsync(cancellationToken);
    }
}