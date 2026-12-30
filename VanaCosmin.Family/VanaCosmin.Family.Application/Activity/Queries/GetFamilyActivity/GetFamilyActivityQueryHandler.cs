using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Activity.Dto;
using VanaCosmin.Family.Application.Activity.Services;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Activity.Queries.GetFamilyActivity;

public class GetFamilyActivityQueryHandler(
    IApplicationDbContext applicationDbContext,
    IFamilyAccessService familyAccess,
    IVaultAccessService vaultAccess)
    : IQueryHandler<GetFamilyActivityQuery, ActivityPageDto?>
{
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
        var mine = await vaultAccess.GetAccessibleAsync(familyVaults, userId, cancellationToken);
        var actions = ActivityCategories.Actions(ActivityCategories.Family, request.Type) ?? [];
        var before = request.Before ?? DateTime.MaxValue;

        var rows = await applicationDbContext.AuditLogs
            .AsNoTracking()
            .Where(a => a.Timestamp < before && actions.Contains(a.Action))
            .Where(a => (a.TargetType == AuditTargetType.Family && a.TargetId == request.FamilyId)
                || familyVaults.Contains(a.VaultId!.Value)
                || familyVaults.Contains(a.DestinationVaultId!.Value))
            .OrderByDescending(a => a.Timestamp)
            .ThenByDescending(a => a.Id)
            .Take(request.Take + 1)
            .ToListAsync(cancellationToken);
        var page = rows.Take(request.Take).ToList();

        var details = page.ToDictionary(r => r.Id, r => ActivityEntries.Parse(r.Details));
        var visible = page.Where(r => r.TargetType == AuditTargetType.Family || ReadableVault(r, mine) is not null).ToList();
        var names = await ActivityEntries.NamesAsync(applicationDbContext,
            page.Select(r => r.ActorUserId).Concat(visible.Select(r => ActivityEntries.SubjectOf(details[r.Id]))).OfType<Guid>(),
            cancellationToken);

        return new ActivityPageDto
        {
            Entries = [.. page.Select(r => visible.Contains(r)
                ? ActivityEntries.Entry(r, details[r.Id], ReadableVault(r, mine), names, includeRequestInfo: false)
                : ActivityEntries.HiddenEntry(r, names))],
            NextBefore = rows.Count > page.Count ? page[^1].Timestamp : null,
        };
    }

    private static Guid? ReadableVault(AuditLog row, HashSet<Guid> mine) =>
        new[] { row.VaultId, row.DestinationVaultId }.FirstOrDefault(id => id is { } vaultId && mine.Contains(vaultId));
}