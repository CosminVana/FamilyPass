using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Services;

public class SessionValidator(IApplicationDbContext applicationDbContext, IMemoryCache cache, TimeProvider timeProvider)
{
    public static readonly TimeSpan CacheLifetime = TimeSpan.FromMinutes(1);

    public async Task<bool> IsActiveAsync(Guid userId, Guid sessionId, CancellationToken cancellationToken)
    {
        var key = Key(sessionId);
        if (cache.TryGetValue(key, out (Guid UserId, bool Active) cached))
            return cached.UserId == userId && cached.Active;

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var active = await applicationDbContext.RefreshTokens
            .AsNoTracking()
            .Where(t => t.UserId == userId && t.SessionId == sessionId)
            .ActiveHeads(now)
            .AnyAsync(cancellationToken);

        cache.Set(key, (userId, active), CacheLifetime);
        return active;
    }

    public void Forget(Guid sessionId) => cache.Remove(Key(sessionId));

    public void Forget(IEnumerable<Guid> sessionIds)
    {
        foreach (var sessionId in sessionIds)
            Forget(sessionId);
    }

    private static string Key(Guid sessionId) => $"session-active:{sessionId}";
}

public static class RefreshTokenQueries
{
    public static IQueryable<RefreshToken> ActiveHeads(this IQueryable<RefreshToken> tokens, DateTime now) =>
        tokens.Where(t => t.RevokedAt == null && t.ReplacedByTokenHash == null && t.ExpiresAt > now);
}