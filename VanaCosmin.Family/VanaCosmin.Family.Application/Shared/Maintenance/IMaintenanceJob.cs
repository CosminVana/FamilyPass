namespace VanaCosmin.Family.Application.Shared.Maintenance;

public interface IMaintenanceJob
{
    string Name { get; }

    Task RunAsync(CancellationToken cancellationToken);
}