using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Users.Dto;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Queries.GetVaultMembers;

public class GetVaultMembersQueryHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    TimeProvider timeProvider)
    : IQueryHandler<GetVaultMembersQuery, VaultMemberDto[]?>
{
    public async Task<VaultMemberDto[]?> Handle(GetVaultMembersQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var withKeys = request.Status == VaultMemberStatus.PendingKey;
        var access = withKeys
            ? await vaultAccess.RequireManageAsync(request.VaultId, userId, cancellationToken)
            : await vaultAccess.RequireViewAsync(request.VaultId, userId, cancellationToken);
        if (access is null)
            return null;

        var now = timeProvider.GetUtcNow().UtcDateTime;

        var members = await applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => m.VaultId == request.VaultId && (m.ExpiresAt == null || m.ExpiresAt > now))
            .Where(m => request.Status == null || m.Status == request.Status)
            .OrderBy(m => m.CreatedAt)
            .ThenBy(m => m.UserId)
            .Select(m => new VaultMemberDto
            {
                UserId = m.UserId,
                Email = m.User.Email ?? string.Empty,
                DisplayName = m.User.DisplayName,
                Permission = m.Permission,
                Status = m.Status,
                InvitedByUserId = m.InvitedByUserId,
                ExpiresAt = m.ExpiresAt,
            })
            .ToArrayAsync(cancellationToken);
        if (!withKeys || members.Length == 0)
            return members;

        var ids = members.Select(m => m.UserId).ToArray();
        var keys = await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => ids.Contains(k.UserId))
            .Select(UserPublicKeysDto.Projection)
            .ToDictionaryAsync(k => k.UserId, cancellationToken);
        return [.. members.Select(m => m with { Keys = keys.GetValueOrDefault(m.UserId) })];
    }
}