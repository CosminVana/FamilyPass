using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Queries.GetVaults;

public class GetVaultsQueryHandler(
    IApplicationDbContext applicationDbContext,
    IFamilyAccessService familyAccess,
    TimeProvider timeProvider)
    : IQueryHandler<GetVaultsQuery, VaultDto[]?>
{
    public async Task<VaultDto[]?> Handle(GetVaultsQuery request, CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(request.User?.Id, out var userId))
            return [];
        if (request.FamilyId is { } familyId && await familyAccess.GetMembershipAsync(familyId, userId, cancellationToken) is null)
            return null;

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var invitationsOpenSince = VaultInvitations.OpenSince(now);

        var vaults = await applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => m.UserId == userId && (m.ExpiresAt == null || m.ExpiresAt > now))
            .Where(m => m.Status != VaultMemberStatus.Invited || m.CreatedAt > invitationsOpenSince)
            .Where(m => request.FamilyId == null || m.Vault.OwnerFamilyId == request.FamilyId)
            .OrderBy(m => m.Vault.CreatedAt)
            .Select(VaultDto.FromMembership(now))
            .ToArrayAsync(cancellationToken);

        var inviterIds = vaults
            .Where(v => v.Membership.Status == VaultMemberStatus.Invited)
            .Select(v => v.Membership.InvitedByUserId)
            .Distinct()
            .ToArray();
        if (inviterIds.Length == 0)
            return vaults;

        var names = await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => inviterIds.Contains(k.UserId))
            .Select(k => new { k.UserId, Name = k.User.DisplayName ?? k.User.Email })
            .ToDictionaryAsync(k => k.UserId, k => k.Name, cancellationToken);
        return [.. vaults.Select(v => v.Membership.Status == VaultMemberStatus.Invited
            ? v with { Membership = v.Membership with { InvitedByName = names.GetValueOrDefault(v.Membership.InvitedByUserId) } }
            : v)];
    }
}