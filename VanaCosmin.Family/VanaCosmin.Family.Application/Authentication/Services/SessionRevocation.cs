using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Authentication.Services;

public static class SessionRevocation
{
    public static async Task<int> RevokeAsync(
        IApplicationDbContext applicationDbContext,
        Guid userId,
        Guid? keepSessionId,
        string newSecurityStamp,
        DateTime now,
        CancellationToken cancellationToken)
    {
        var tokens = await applicationDbContext.RefreshTokens
            .Where(t => t.UserId == userId && t.RevokedAt == null)
            .ToListAsync(cancellationToken);

        foreach (var token in tokens)
        {
            if (token.SessionId == keepSessionId)
                token.SecurityStamp = newSecurityStamp;
            else
                token.RevokedAt = now;
        }

        return tokens.Where(t => t.SessionId != keepSessionId).Select(t => t.SessionId).Distinct().Count();
    }
}