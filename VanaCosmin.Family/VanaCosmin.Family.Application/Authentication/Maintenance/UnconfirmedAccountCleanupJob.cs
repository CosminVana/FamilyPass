using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Maintenance;

public class UnconfirmedAccountCleanupJob(
    UserManager<ApplicationUser> userManager,
    IApplicationDbContext applicationDbContext,
    UnconfirmedAccountRemover remover,
    TimeProvider timeProvider) : IMaintenanceJob
{
    public const int RetentionDays = 3;

    public string Name => "Unconfirmed account cleanup";

    public async Task RunAsync(CancellationToken cancellationToken) => await PurgeAsync(cancellationToken);

    public async Task<int> PurgeAsync(CancellationToken cancellationToken)
    {
        var cutoff = timeProvider.GetUtcNow().UtcDateTime.AddDays(-RetentionDays);
        var expired = await userManager.Users
            .Where(u => !u.EmailConfirmed && u.CreatedAt < cutoff)
            .Select(u => u.Id)
            .ToListAsync(cancellationToken);

        var removed = 0;
        foreach (var userId in expired)
        {
            await using var transaction = await applicationDbContext.BeginTransactionAsync(cancellationToken);
            if (await remover.RemoveWithinTransactionAsync(userId, cancellationToken))
            {
                await transaction.CommitAsync(cancellationToken);
                removed++;
            }
            else
            {
                await transaction.RollbackAsync(cancellationToken);
            }
        }

        return removed;
    }
}