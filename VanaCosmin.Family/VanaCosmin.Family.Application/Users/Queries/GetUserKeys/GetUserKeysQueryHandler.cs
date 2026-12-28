using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Users.Dto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Users.Queries.GetUserKeys;

public class GetUserKeysQueryHandler(IApplicationDbContext applicationDbContext, TimeProvider timeProvider)
    : IQueryHandler<GetUserKeysQuery, UserPublicKeysDto?>
{
    public async Task<UserPublicKeysDto?> Handle(GetUserKeysQuery request, CancellationToken cancellationToken)
    {
        var callerId = request.User.RequireUserId();
        var targetId = request.UserId;
        var now = timeProvider.GetUtcNow().UtcDateTime;

        var related = targetId == callerId || await applicationDbContext.VaultMembers
            .AsNoTracking()
            .AnyAsync(m => m.UserId == callerId
                && (m.ExpiresAt == null || m.ExpiresAt > now)
                && m.Vault.Members.Any(other => other.UserId == targetId), cancellationToken);
        related = related || await applicationDbContext.FamilyMembers
            .AsNoTracking()
            .AnyAsync(m => m.UserId == callerId
                && m.Status == FamilyMemberStatus.Accepted
                && m.Family.Members.Any(other => other.UserId == targetId && other.Status == FamilyMemberStatus.Accepted), cancellationToken);
        if (!related)
            return null;

        return await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => k.UserId == targetId)
            .Select(UserPublicKeysDto.Projection)
            .SingleOrDefaultAsync(cancellationToken);
    }
}