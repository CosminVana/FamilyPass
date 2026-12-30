using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Application.Shared.Maintenance;

public class AuditRequestInfoRetentionJob(IApplicationDbContext applicationDbContext, AuditConfig auditConfig, TimeProvider timeProvider)
    : IMaintenanceJob
{
    private const int BatchSize = 500;
    private const string NamesADevice = $"\"{AuditPersonalData.DeviceNameProperty}\":";

    public string Name => "Audit request information retention";

    public async Task RunAsync(CancellationToken cancellationToken)
    {
        var cutoff = timeProvider.GetUtcNow().UtcDateTime.AddDays(-auditConfig.RequestInfoRetentionDays);
        var old = applicationDbContext.AuditLogs.Where(a => a.Timestamp < cutoff);

        await old
            .Where(a => a.IpAddress != null || a.UserAgent != null)
            .ExecuteUpdateAsync(s => s.SetProperty(a => a.IpAddress, (string?)null).SetProperty(a => a.UserAgent, (string?)null),
                cancellationToken);

        var namingADevice = await old
            .Where(a => a.Details != null && a.Details.Contains(NamesADevice))
            .Select(a => a.Id)
            .ToListAsync(cancellationToken);
        foreach (var ids in namingADevice.Chunk(BatchSize))
        {
            var entries = await applicationDbContext.AuditLogs.Where(a => ids.Contains(a.Id)).ToListAsync(cancellationToken);
            foreach (var entry in entries)
                entry.Details = AuditPersonalData.RemoveFrom(entry.Details!);
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
    }
}