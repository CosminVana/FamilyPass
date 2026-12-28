using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Queries.GetFamilyMembers;

public class GetFamilyMembersQueryHandler(
    IApplicationDbContext applicationDbContext,
    IFamilyAccessService familyAccess,
    TimeProvider timeProvider)
    : IQueryHandler<GetFamilyMembersQuery, FamilyMemberDto[]?>
{
    public async Task<FamilyMemberDto[]?> Handle(GetFamilyMembersQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await familyAccess.GetMembershipAsync(request.FamilyId, userId, cancellationToken) is null)
            return null;

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var members = await applicationDbContext.FamilyMembers
            .AsNoTracking()
            .Where(m => m.FamilyId == request.FamilyId && m.Status == FamilyMemberStatus.Accepted)
            .OrderBy(m => m.Role).ThenBy(m => m.JoinedAt)
            .Select(m => new { m.UserId, m.User.Email, m.User.DisplayName, m.Role, m.JoinedAt })
            .ToListAsync(cancellationToken);

        var visible = applicationDbContext.VaultMembers
            .Where(m => m.UserId == userId && (m.ExpiresAt == null || m.ExpiresAt > now) && m.Vault.OwnerFamilyId == request.FamilyId)
            .Select(m => m.VaultId);
        var memberIds = members.Select(m => m.UserId).ToList();
        var rows = await applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => memberIds.Contains(m.UserId) && visible.Contains(m.VaultId))
            .Select(m => new { m.UserId, m.VaultId })
            .ToListAsync(cancellationToken);
        var vaultsByUser = rows.ToLookup(r => r.UserId, r => r.VaultId);

        return [.. members.Select(m => new FamilyMemberDto
        {
            UserId = m.UserId,
            Email = m.Email,
            DisplayName = m.DisplayName,
            Role = m.Role,
            JoinedAt = m.JoinedAt,
            VaultIds = [.. vaultsByUser[m.UserId]],
        })];
    }
}