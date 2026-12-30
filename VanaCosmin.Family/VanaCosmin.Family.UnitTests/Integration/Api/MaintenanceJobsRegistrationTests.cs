using Microsoft.Extensions.DependencyInjection;
using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Infrastructure.BackgroundJobs;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Api;

[TestClass]
public sealed class MaintenanceJobsRegistrationTests : IDisposable
{
    private readonly ApiFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    [TestMethod]
    public void Every_maintenance_job_runs_in_the_api()
    {
        using var scope = _factory.Services.CreateScope();

        var registered = scope.ServiceProvider.GetServices<IMaintenanceJob>().Select(j => j.GetType()).ToList();

        var written = new[] { typeof(IMaintenanceJob).Assembly, typeof(MaintenanceHostedService).Assembly }
            .SelectMany(a => a.GetTypes())
            .Where(t => t is { IsClass: true, IsAbstract: false } && t.IsAssignableTo(typeof(IMaintenanceJob)))
            .ToList();
        CollectionAssert.AreEquivalent(written, registered);
    }
}