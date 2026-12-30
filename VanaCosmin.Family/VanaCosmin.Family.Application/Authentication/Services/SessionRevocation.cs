using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Authentication.Services;

public static class SessionRevocation
{
    public static async Task<bool> EndAsync(
        IApplicationDbContext applicationDbContext,
        Guid sessionId,
        DateTime now,
        CancellationToken cancellationToken) =>
        await applicationDbContext.RefreshTokens
            .Where(t => t.SessionId == sessionId && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, now), cancellationToken) > 0;

    public static async Task<IReadOnlyCollection<Guid>> EndOthersAsync(
        IApplicationDbContext applicationDbContext,
        Guid userId,
        Guid? keepSessionId,
        string newSecurityStamp,
        DateTime now,
        CancellationToken cancellationToken)
    {
        var active = applicationDbContext.RefreshTokens.Where(t => t.UserId == userId && t.RevokedAt == null);
        var others = active.Where(t => t.SessionId != keepSessionId);

        var ended = await others.Select(t => t.SessionId).Distinct().ToListAsync(cancellationToken);
        await others.ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, now), cancellationToken);
        await active
            .Where(t => t.SessionId == keepSessionId)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.SecurityStamp, newSecurityStamp), cancellationToken);

        return ended;
    }
}