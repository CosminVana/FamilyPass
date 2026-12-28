using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using NSubstitute;
using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Infrastructure.BackgroundJobs;

namespace VanaCosmin.Family.UnitTests.Infrastructure.BackgroundJobs;

[TestClass]
public class MaintenanceHostedServiceTests
{
    private sealed class RecordingJob(string name, List<string> log, bool fail = false) : IMaintenanceJob
    {
        public string Name => name;

        public Task RunAsync(CancellationToken cancellationToken)
        {
            log.Add(name);
            return fail ? throw new InvalidOperationException("boom") : Task.CompletedTask;
        }
    }

    [TestMethod]
    public async Task Runs_every_job_and_a_failing_job_does_not_stop_the_others()
    {
        var log = new List<string>();
        var emailService = Substitute.For<IEmailService>();
        var services = new ServiceCollection();
        services.AddScoped<IMaintenanceJob>(_ => new RecordingJob("first", log, fail: true));
        services.AddScoped<IMaintenanceJob>(_ => new RecordingJob("second", log));
        services.AddScoped(_ => emailService);
        var provider = services.BuildServiceProvider();

        var hostedService = new MaintenanceHostedService(provider.GetRequiredService<IServiceScopeFactory>(),
            TimeProvider.System, NullLogger<MaintenanceHostedService>.Instance);

        await hostedService.RunAllAsync(CancellationToken.None);

        CollectionAssert.AreEqual(new[] { "first", "second" }, log);
        await emailService.Received(1).SendQueuedAsync(Arg.Any<CancellationToken>());
    }
}