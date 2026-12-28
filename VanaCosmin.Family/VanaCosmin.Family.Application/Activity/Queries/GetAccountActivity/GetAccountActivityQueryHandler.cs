using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Activity.Dto;
using VanaCosmin.Family.Application.Activity.Services;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Activity.Queries.GetAccountActivity;

public class GetAccountActivityQueryHandler(IApplicationDbContext applicationDbContext)
    : IQueryHandler<GetAccountActivityQuery, ActivityPageDto>
{
    public async Task<ActivityPageDto> Handle(GetAccountActivityQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        Guid? me = userId;
        var actions = ActivityCategories.Actions(ActivityCategories.Account, request.Type) ?? [];
        var before = request.Before ?? DateTime.MaxValue;
        var sessions = applicationDbContext.RefreshTokens.Where(t => t.UserId == userId).Select(t => (Guid?)t.SessionId);
        var aboutMe = $"%\"memberUserId\":\"{userId}\"%";

        var rows = await applicationDbContext.AuditLogs
            .AsNoTracking()
            .Where(a => a.Timestamp < before && actions.Contains(a.Action))
            .Where(a => a.ActorUserId == me
                || (a.TargetType == AuditTargetType.User && a.TargetId == me && a.Action != AuditAction.FingerprintMismatch)
                || (a.TargetType == AuditTargetType.Session && sessions.Contains(a.TargetId))
                || (a.Details != null && EF.Functions.Like(a.Details, aboutMe)))
            .OrderByDescending(a => a.Timestamp)
            .ThenByDescending(a => a.Id)
            .Take(request.Take)
            .ToListAsync(cancellationToken);

        var details = rows.ToDictionary(r => r.Id, r => ActivityEntries.Parse(r.Details));
        var names = await ActivityEntries.NamesAsync(applicationDbContext,
            rows.Select(r => r.ActorUserId).OfType<Guid>().Concat(details.Values.Select(ActivityEntries.SubjectOf).OfType<Guid>()),
            cancellationToken);

        return new ActivityPageDto
        {
            Entries = [.. rows.Select(r => ActivityEntries.Entry(r, details[r.Id], ActivityEntries.VaultsOf(r, details[r.Id]).Cast<Guid?>().FirstOrDefault(), names, includeRequestInfo: true))],
            NextBefore = rows.Count == request.Take ? rows[^1].Timestamp : null,
        };
    }
}