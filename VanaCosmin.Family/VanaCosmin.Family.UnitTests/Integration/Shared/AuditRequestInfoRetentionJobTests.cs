using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Shared;

[TestClass]
public sealed class AuditRequestInfoRetentionJobTests : IDisposable
{
    private const string SignInDetails = """{"sessionId":"s","deviceName":"Ana's laptop"}""";

    private readonly SqliteDbContextFactory _factory = new();
    private readonly TestTimeProvider _time = new();

    public void Dispose() => _factory.Dispose();

    private AuditLog Entry(int daysAgo, string? details = SignInDetails) => new()
    {
        Id = Guid.NewGuid(),
        ActorUserId = Guid.NewGuid(),
        Action = AuditAction.SignedIn,
        TargetType = AuditTargetType.Session,
        TargetId = Guid.NewGuid(),
        Timestamp = _time.Now.UtcDateTime.AddDays(-daysAgo),
        IpAddress = "203.0.113.7",
        UserAgent = "Firefox",
        Details = details,
    };

    private async Task<Dictionary<Guid, AuditLog>> RunAsync(params AuditLog[] entries)
    {
        await using (var seed = _factory.CreateContext())
        {
            seed.AuditLogs.AddRange(entries);
            await seed.SaveChangesAsync();
        }

        await using (var context = _factory.CreateContext())
            await new AuditRequestInfoRetentionJob(context, new AuditConfig(), _time).RunAsync(CancellationToken.None);

        await using var read = _factory.CreateContext();
        return await read.AuditLogs.ToDictionaryAsync(a => a.Id);
    }

    [TestMethod]
    public async Task After_90_days_an_entry_stays_without_its_address_browser_and_device()
    {
        var old = Entry(daysAgo: 91);
        var recent = Entry(daysAgo: 89);

        var entries = await RunAsync(old, recent);

        var cleared = entries[old.Id];
        Assert.IsNull(cleared.IpAddress);
        Assert.IsNull(cleared.UserAgent);
        Assert.AreEqual("""{"sessionId":"s"}""", cleared.Details);
        Assert.AreEqual(old.ActorUserId, cleared.ActorUserId);
        Assert.AreEqual(old.TargetId, cleared.TargetId);
        Assert.AreEqual(old.Timestamp, cleared.Timestamp);
        var kept = entries[recent.Id];
        Assert.AreEqual("203.0.113.7", kept.IpAddress);
        Assert.AreEqual("Firefox", kept.UserAgent);
        Assert.AreEqual(SignInDetails, kept.Details);
    }

    [TestMethod]
    public async Task Details_without_a_device_stay_as_they_are()
    {
        const string change = """{"vaultId":"v","revision":2}""";
        var item = Entry(daysAgo: 200, change);
        var bare = Entry(daysAgo: 200, details: null);

        var entries = await RunAsync(item, bare);

        Assert.AreEqual(change, entries[item.Id].Details);
        Assert.IsNull(entries[bare.Id].Details);
        Assert.IsNull(entries[bare.Id].IpAddress);
    }

    [TestMethod]
    public async Task Clears_more_entries_than_one_batch_holds()
    {
        var entries = await RunAsync([.. Enumerable.Range(0, 1201).Select(_ => Entry(daysAgo: 100))]);

        Assert.HasCount(1201, entries);
        Assert.IsTrue(entries.Values.All(e => e.Details == """{"sessionId":"s"}"""));
    }
}