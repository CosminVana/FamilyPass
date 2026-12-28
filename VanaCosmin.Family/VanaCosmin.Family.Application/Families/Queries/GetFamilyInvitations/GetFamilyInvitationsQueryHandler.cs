using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Families.Queries.GetFamilyInvitations;

public class GetFamilyInvitationsQueryHandler(
    IApplicationDbContext applicationDbContext,
    IFamilyAccessService familyAccess,
    TimeProvider timeProvider)
    : IQueryHandler<GetFamilyInvitationsQuery, FamilyInvitationDto[]?>
{
    public async Task<FamilyInvitationDto[]?> Handle(GetFamilyInvitationsQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await familyAccess.RequireAdminAsync(request.FamilyId, userId, cancellationToken) is null)
            return null;

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var invitations = await applicationDbContext.FamilyInvitations
            .AsNoTracking()
            .Where(i => i.FamilyId == request.FamilyId && i.AcceptedAt == null && i.DeclinedAt == null && i.RevokedAt == null)
            .OrderByDescending(i => i.CreatedAt)
            .ToListAsync(cancellationToken);
        return [.. invitations.Select(i => new FamilyInvitationDto
        {
            Id = i.Id,
            FamilyId = i.FamilyId,
            Email = i.Email,
            Role = i.Role,
            InvitedByUserId = i.InvitedByUserId,
            CreatedAt = i.CreatedAt,
            ExpiresAt = i.ExpiresAt,
            Expired = i.ExpiresAt <= now,
            PlannedVaults = FamilyInvitationViews.Planned(i),
        })];
    }
}