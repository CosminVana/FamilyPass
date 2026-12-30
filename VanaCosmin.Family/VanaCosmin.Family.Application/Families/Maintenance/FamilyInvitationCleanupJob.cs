using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Families.Maintenance;

public class FamilyInvitationCleanupJob(IApplicationDbContext applicationDbContext, TimeProvider timeProvider) : IMaintenanceJob
{
    public string Name => "Family invitation clean-up";

    public async Task RunAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var plannedVaultsSince = now.AddDays(-FamilyErrors.PlannedVaultsWindowDays);

        await applicationDbContext.FamilyInvitations
            .Where(i => i.AcceptedAt != null
                ? i.AcceptedAt <= plannedVaultsSince
                : i.DeclinedAt != null || i.RevokedAt != null || i.ExpiresAt <= now)
            .ExecuteDeleteAsync(cancellationToken);
    }
}