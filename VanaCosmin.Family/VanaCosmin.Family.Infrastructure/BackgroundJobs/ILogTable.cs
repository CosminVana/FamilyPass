namespace VanaCosmin.Family.Infrastructure.BackgroundJobs;

public interface ILogTable
{
    Task<int> DeleteBeforeAsync(DateTime cutoff, int maxRows, CancellationToken cancellationToken);
}