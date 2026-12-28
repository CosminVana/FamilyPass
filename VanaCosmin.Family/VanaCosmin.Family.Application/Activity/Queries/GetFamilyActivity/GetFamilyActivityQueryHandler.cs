using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Activity.Dto;
using VanaCosmin.Family.Application.Activity.Services;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Activity.Queries.GetFamilyActivity;

public class GetFamilyActivityQueryHandler(IApplicationDbContext applicationDbContext, IFamilyAccessService familyAccess)
    : IQueryHandler<GetFamilyActivityQuery, ActivityPageDto?>
{
    private const int Batch = 200;
    private const int MaxScanned = 2000;

    public async Task<ActivityPageDto?> Handle(GetFamilyActivityQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await familyAccess.GetMembershipAsync(request.FamilyId, userId, cancellationToken) is null)
            return null;

        var familyVaults = await applicationDbContext.Vaults
            .AsNoTracking()
            .Where(v => v.OwnerFamilyId == request.FamilyId)
            .Select(v => v.Id)
            .ToListAsync(cancellationToken);
        var mine = (await applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => m.UserId == userId && m.Status == VaultMemberStatus.Active && familyVaults.Contains(m.VaultId))
            .Select(m => m.VaultId)
            .ToListAsync(cancellationToken)).ToHashSet();
        var family = familyVaults.ToHashSet();
        var actions = ActivityCategories.Actions(ActivityCategories.Family, request.Type) ?? [];
        Guid? familyId = request.FamilyId;
        var familyVaultTargets = familyVaults.Select(id => (Guid?)id).ToList();

        var query = applicationDbContext.AuditLogs
            .AsNoTracking()
            .Where(a => actions.Contains(a.Action))
            .Where(a => (a.TargetType == AuditTargetType.Family && a.TargetId == familyId)
                || (a.TargetType == AuditTargetType.Vault && familyVaultTargets.Contains(a.TargetId))
                || a.TargetType == AuditTargetType.Item
                || a.TargetType == AuditTargetType.Folder);

        List<(AuditLog Row, Guid? VaultId)> found = [];
        var before = request.Before ?? DateTime.MaxValue;
        var scanned = 0;
        var more = true;
        while (more && found.Count < request.Take && scanned < MaxScanned)
        {
            var cursor = before;
            var rows = await query
                .Where(a => a.Timestamp < cursor)
                .OrderByDescending(a => a.Timestamp)
                .ThenByDescending(a => a.Id)
                .Take(Batch)
                .ToListAsync(cancellationToken);
            var read = 0;
            foreach (var row in rows)
            {
                read++;
                before = row.Timestamp;
                var vaultId = row.TargetType == AuditTargetType.Family
                    ? (Guid?)null
                    : ActivityEntries.VaultsOf(row, ActivityEntries.Parse(row.Details)).Cast<Guid?>().FirstOrDefault(id => family.Contains(id!.Value));
                if (row.TargetType == AuditTargetType.Family || vaultId is not null)
                    found.Add((row, vaultId));
                if (found.Count == request.Take)
                    break;
            }
            scanned += read;
            more = rows.Count == Batch || read < rows.Count;
        }

        var details = found.ToDictionary(f => f.Row.Id, f => ActivityEntries.Parse(f.Row.Details));
        var visible = found.Where(f => f.VaultId is null || mine.Contains(f.VaultId.Value)).Select(f => f.Row.Id).ToHashSet();
        var names = await ActivityEntries.NamesAsync(applicationDbContext,
            found.Select(f => f.Row.ActorUserId).OfType<Guid>()
                .Concat(found.Where(f => visible.Contains(f.Row.Id)).Select(f => ActivityEntries.SubjectOf(details[f.Row.Id])).OfType<Guid>()),
            cancellationToken);

        return new ActivityPageDto
        {
            Entries = [.. found.Select(f => visible.Contains(f.Row.Id)
                ? ActivityEntries.Entry(f.Row, details[f.Row.Id], f.VaultId, names, includeRequestInfo: false)
                : ActivityEntries.HiddenEntry(f.Row, names))],
            NextBefore = more ? before : null,
        };
    }
}