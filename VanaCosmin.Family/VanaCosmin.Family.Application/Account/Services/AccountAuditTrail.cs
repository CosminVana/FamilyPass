using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Services;

public static class AccountAuditTrail
{
    public static async Task AnonymizeAsync(IApplicationDbContext applicationDbContext, Guid userId, CancellationToken cancellationToken)
    {
        var entries = applicationDbContext.AuditLogs
            .Where(a => a.ActorUserId == userId || (a.TargetType == AuditTargetType.User && a.TargetId == userId));
        await entries.ExecuteUpdateAsync(s => s.SetProperty(a => a.IpAddress, (string?)null).SetProperty(a => a.UserAgent, (string?)null),
            cancellationToken);

        var withDetails = await entries.Where(a => a.Details != null).ToListAsync(cancellationToken);
        foreach (var entry in withDetails)
            entry.Details = AuditPersonalData.RemoveFrom(entry.Details!);
        await applicationDbContext.SaveChangesAsync(cancellationToken);
    }
}