using NSubstitute;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Infrastructure.BackgroundJobs;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Infrastructure.BackgroundJobs;

[TestClass]
public class LogRetentionJobTests
{
    private readonly ILogTable _logs = Substitute.For<ILogTable>();
    private readonly TestTimeProvider _time = new();

    private Task RunAsync(LoggingConfig config) => new LogRetentionJob(_logs, config, _time).RunAsync(CancellationToken.None);

    [TestMethod]
    public async Task Deletes_logs_older_than_30_days_by_default()
    {
        await RunAsync(new LoggingConfig());

        await _logs.Received(1).DeleteBeforeAsync(_time.Now.UtcDateTime.AddDays(-30), LogRetentionJob.BatchSize, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Continues_until_no_old_logs_are_left()
    {
        _logs.DeleteBeforeAsync(default, default, default).ReturnsForAnyArgs(LogRetentionJob.BatchSize, LogRetentionJob.BatchSize, 7);

        await RunAsync(new LoggingConfig { RetentionDays = 5 });

        await _logs.Received(3).DeleteBeforeAsync(_time.Now.UtcDateTime.AddDays(-5), LogRetentionJob.BatchSize, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Stops_when_there_is_no_log_table()
    {
        _logs.DeleteBeforeAsync(default, default, default).ReturnsForAnyArgs(-1);

        await RunAsync(new LoggingConfig());

        await _logs.ReceivedWithAnyArgs(1).DeleteBeforeAsync(default, default, default);
    }
}