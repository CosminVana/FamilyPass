using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Shared;

[TestClass]
public class AuditLogRetentionJobTests
{
    [TestMethod]
    public async Task Deletes_only_rows_older_than_the_retention_period()
    {
        using var factory = new SqliteDbContextFactory();
        var time = new TestTimeProvider();
        var now = time.Now.UtcDateTime;

        await using (var seed = factory.CreateContext())
        {
            seed.AuditLogs.AddRange(
                Log(now.AddMonths(-12).AddDays(-1)),
                Log(now.AddMonths(-24)),
                Log(now.AddMonths(-12).AddDays(1)),
                Log(now.AddDays(-1)));
            await seed.SaveChangesAsync();
        }

        await using var context = factory.CreateContext();
        var deleted = await new AuditLogRetentionJob(context, new AuditConfig { RetentionMonths = 12 }, time)
            .PurgeAsync(CancellationToken.None);

        Assert.AreEqual(2, deleted);
        var remaining = await context.AuditLogs.Select(a => a.Timestamp).ToListAsync();
        Assert.IsTrue(remaining.All(t => t > now.AddMonths(-12)));
        Assert.HasCount(2, remaining);
    }

    private static AuditLog Log(DateTime timestamp) => new()
    {
        Id = Guid.NewGuid(),
        Action = AuditAction.SignedIn,
        TargetType = AuditTargetType.User,
        Timestamp = timestamp,
    };
}