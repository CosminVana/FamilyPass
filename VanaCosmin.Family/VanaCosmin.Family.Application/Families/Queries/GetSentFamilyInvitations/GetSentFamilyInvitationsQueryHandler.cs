using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Queries.GetSentFamilyInvitations;

public class GetSentFamilyInvitationsQueryHandler(IApplicationDbContext applicationDbContext, TimeProvider timeProvider)
    : IQueryHandler<GetSentFamilyInvitationsQuery, SentFamilyInvitationDto[]>
{
    public async Task<SentFamilyInvitationDto[]> Handle(GetSentFamilyInvitationsQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var since = timeProvider.GetUtcNow().UtcDateTime.AddDays(-FamilyErrors.PlannedVaultsWindowDays);
        var invitations = await applicationDbContext.FamilyInvitations
            .AsNoTracking()
            .Where(i => i.InvitedByUserId == userId && i.AcceptedAt != null && i.AcceptedAt > since && i.AcceptedUserId != null
                && i.Family.Members.Any(m => m.UserId == i.AcceptedUserId && m.Status == FamilyMemberStatus.Accepted))
            .ToListAsync(cancellationToken);
        return [.. invitations
            .Where(i => i.PlannedVaults.Count > 0)
            .Select(i => new SentFamilyInvitationDto
            {
                Id = i.Id,
                FamilyId = i.FamilyId,
                AcceptedUserId = i.AcceptedUserId!.Value,
                AcceptedAt = i.AcceptedAt!.Value,
                PlannedVaults = FamilyInvitationViews.Planned(i),
            })];
    }
}