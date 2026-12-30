using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Infrastructure.BackgroundJobs;

public class LogRetentionJob(ILogTable logTable, LoggingConfig loggingConfig, TimeProvider timeProvider) : IMaintenanceJob
{
    public const int BatchSize = 4000;

    public string Name => "Log retention";

    public async Task RunAsync(CancellationToken cancellationToken)
    {
        var cutoff = timeProvider.GetUtcNow().UtcDateTime.AddDays(-loggingConfig.RetentionDays);
        int deleted;
        do
        {
            deleted = await logTable.DeleteBeforeAsync(cutoff, BatchSize, cancellationToken);
        }
        while (deleted == BatchSize);
    }
}