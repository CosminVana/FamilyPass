using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Application.Shared.Maintenance;

public class AuditLogRetentionJob(IApplicationDbContext applicationDbContext, AuditConfig auditConfig, TimeProvider timeProvider)
    : IMaintenanceJob
{
    public string Name => "Audit log retention";

    public async Task RunAsync(CancellationToken cancellationToken) => await PurgeAsync(cancellationToken);

    public Task<int> PurgeAsync(CancellationToken cancellationToken)
    {
        var cutoff = timeProvider.GetUtcNow().UtcDateTime.AddMonths(-auditConfig.RetentionMonths);

        return applicationDbContext.AuditLogs
            .Where(a => a.Timestamp < cutoff)
            .ExecuteDeleteAsync(cancellationToken);
    }
}