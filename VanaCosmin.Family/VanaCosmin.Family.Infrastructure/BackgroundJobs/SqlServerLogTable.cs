using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Common;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Persistence;

namespace VanaCosmin.Family.Infrastructure.BackgroundJobs;

[MapServiceDependency(nameof(SqlServerLogTable))]
public class SqlServerLogTable(ApplicationDbContext applicationDbContext) : ILogTable
{
    private const string DeleteIfTheTableExists =
        $"IF OBJECT_ID(N'{LoggingConfig.TableName}', N'U') IS NOT NULL "
        + $"DELETE TOP ({{1}}) FROM [{LoggingConfig.TableName}] WHERE [TimeStamp] < {{0}}";

    public Task<int> DeleteBeforeAsync(DateTime cutoff, int maxRows, CancellationToken cancellationToken) =>
        applicationDbContext.Database.ExecuteSqlRawAsync(DeleteIfTheTableExists, [cutoff, maxRows], cancellationToken);
}