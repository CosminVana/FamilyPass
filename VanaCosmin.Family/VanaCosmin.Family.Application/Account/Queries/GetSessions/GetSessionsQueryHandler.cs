using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Identity;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Queries.GetSessions;

public class GetSessionsQueryHandler(IApplicationDbContext applicationDbContext, TimeProvider timeProvider)
    : IQueryHandler<GetSessionsQuery, IReadOnlyList<SessionDto>?>,
      IQueryHandler<GetSessionsSummaryQuery, SessionsSummaryDto?>
{
    public const int NewDeviceDays = 7;

    public Task<IReadOnlyList<SessionDto>?> Handle(GetSessionsQuery request, CancellationToken cancellationToken) =>
        LoadAsync(request.User, cancellationToken);

    public async Task<SessionsSummaryDto?> Handle(GetSessionsSummaryQuery request, CancellationToken cancellationToken)
    {
        var sessions = await LoadAsync(request.User, cancellationToken);
        if (sessions is null)
            return null;

        var others = sessions.Where(s => !s.IsCurrent).ToList();
        return new SessionsSummaryDto
        {
            Total = sessions.Count,
            Others = others.Count,
            HasNewDevice = others.Any(s => s.IsNewDevice),
        };
    }

    private async Task<IReadOnlyList<SessionDto>?> LoadAsync(ICurrentUser? user, CancellationToken cancellationToken)
    {
        if (user is null || !Guid.TryParse(user.Id, out var userId))
            return null;

        var currentSessionId = TokenService.GetSessionId(user.Principal);
        var now = timeProvider.GetUtcNow().UtcDateTime;

        var heads = await applicationDbContext.RefreshTokens
            .AsNoTracking()
            .Where(t => t.UserId == userId)
            .ActiveHeads(now)
            .Select(t => new { t.SessionId, t.DeviceName, t.UserAgent, t.LastUsedAt })
            .ToListAsync(cancellationToken);
        if (heads.Count == 0)
            return [];

        var sessionIds = heads.Select(h => h.SessionId).Distinct().ToList();

        var startedAt = await applicationDbContext.RefreshTokens
            .AsNoTracking()
            .Where(t => t.UserId == userId && sessionIds.Contains(t.SessionId))
            .GroupBy(t => t.SessionId)
            .Select(g => new { SessionId = g.Key, CreatedAt = g.Min(t => t.CreatedAt) })
            .ToDictionaryAsync(s => s.SessionId, s => s.CreatedAt, cancellationToken);

        var newDeviceSince = now.AddDays(-NewDeviceDays);
        var auditTargets = sessionIds.Select(id => (Guid?)id).ToList();
        var newDeviceSessions = (await applicationDbContext.AuditLogs
            .AsNoTracking()
            .Where(a => a.ActorUserId == userId
                && a.Action == AuditAction.NewDeviceLogin
                && a.TargetType == AuditTargetType.Session
                && a.Timestamp >= newDeviceSince
                && auditTargets.Contains(a.TargetId))
            .Select(a => a.TargetId!.Value)
            .ToListAsync(cancellationToken))
            .ToHashSet();

        return
        [
            .. heads
                .GroupBy(h => h.SessionId)
                .Select(g => g.MaxBy(h => h.LastUsedAt)!)
                .Select(h => new SessionDto
                {
                    Id = h.SessionId,
                    DeviceName = h.DeviceName,
                    Browser = DeviceFingerprint.BrowserOf(h.UserAgent),
                    OperatingSystem = DeviceFingerprint.OperatingSystemOf(h.UserAgent),
                    CreatedAt = startedAt.GetValueOrDefault(h.SessionId, h.LastUsedAt),
                    LastUsedAt = h.LastUsedAt,
                    IsCurrent = h.SessionId == currentSessionId,
                    IsNewDevice = newDeviceSessions.Contains(h.SessionId),
                })
                .OrderByDescending(s => s.IsCurrent)
                .ThenByDescending(s => s.LastUsedAt),
        ];
    }
}