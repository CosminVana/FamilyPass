using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Services;

[MapServiceDependency(nameof(FamilyAccessService))]
public class FamilyAccessService(IApplicationDbContext applicationDbContext) : IFamilyAccessService
{
    public Task<FamilyMembership?> GetMembershipAsync(Guid familyId, Guid userId, CancellationToken cancellationToken) =>
        applicationDbContext.FamilyMembers
            .AsNoTracking()
            .Where(m => m.FamilyId == familyId && m.UserId == userId && m.Status == FamilyMemberStatus.Accepted)
            .Select(m => new FamilyMembership(m.FamilyId, m.UserId, m.Role))
            .SingleOrDefaultAsync(cancellationToken);

    public async Task<FamilyMembership?> RequireAdminAsync(Guid familyId, Guid userId, CancellationToken cancellationToken)
    {
        var membership = await GetMembershipAsync(familyId, userId, cancellationToken);
        if (membership is not null && membership.Role is not (FamilyRole.Owner or FamilyRole.Admin))
            throw new ForbiddenException();
        return membership;
    }

    public async Task<FamilyMembership?> RequireOwnerAsync(Guid familyId, Guid userId, CancellationToken cancellationToken)
    {
        var membership = await GetMembershipAsync(familyId, userId, cancellationToken);
        if (membership is not null && membership.Role != FamilyRole.Owner)
            throw new ForbiddenException();
        return membership;
    }
}