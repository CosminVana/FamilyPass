using Cortex.Mediator.Queries;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Families.Queries.GetMyFamilyInvitations;

public class GetMyFamilyInvitationsQueryHandler(IApplicationDbContext applicationDbContext, TimeProvider timeProvider)
    : IQueryHandler<GetMyFamilyInvitationsQuery, ReceivedFamilyInvitationDto[]>
{
    public async Task<ReceivedFamilyInvitationDto[]> Handle(GetMyFamilyInvitationsQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var caller = await FamilyInvitationViews.CallerAsync(applicationDbContext, userId, cancellationToken);
        if (caller is not { EmailConfirmed: true, NormalizedEmail: { } email })
            return [];

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var invitations = applicationDbContext.FamilyInvitations
            .Where(i => i.NormalizedEmail == email
                && i.AcceptedAt == null && i.DeclinedAt == null && i.RevokedAt == null && i.ExpiresAt > now
                && !i.Family.Members.Any(m => m.UserId == userId))
            .OrderByDescending(i => i.CreatedAt);
        return await FamilyInvitationViews.ReceivedAsync(applicationDbContext, invitations, caller, now, cancellationToken);
    }
}