using Cortex.Mediator.Queries;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Application.Families.Queries.GetFamilyInvitationByToken;

public class GetFamilyInvitationByTokenQueryHandler(IApplicationDbContext applicationDbContext, TimeProvider timeProvider)
    : IQueryHandler<GetFamilyInvitationByTokenQuery, ReceivedFamilyInvitationDto?>
{
    public async Task<ReceivedFamilyInvitationDto?> Handle(GetFamilyInvitationByTokenQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var hash = FamilyInvitationTokens.Hash(request.Token);
        if (hash is null)
            return null;

        var caller = await FamilyInvitationViews.CallerAsync(applicationDbContext, userId, cancellationToken);
        var found = await FamilyInvitationViews.ReceivedAsync(applicationDbContext,
            applicationDbContext.FamilyInvitations.Where(i => i.TokenHash == hash), caller,
            timeProvider.GetUtcNow().UtcDateTime, cancellationToken);
        return found.SingleOrDefault();
    }
}