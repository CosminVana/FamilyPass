using Cortex.Mediator.Commands;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Commands.RevokeFamilyInvitation;

public class RevokeFamilyInvitationCommandHandler(
    IApplicationDbContext applicationDbContext,
    IFamilyAccessService familyAccess,
    IAuditService auditService,
    TimeProvider timeProvider)
    : ICommandHandler<RevokeFamilyInvitationCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(RevokeFamilyInvitationCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await familyAccess.RequireAdminAsync(request.FamilyId, userId, cancellationToken) is null)
            return null;

        var invitation = await applicationDbContext.FamilyInvitations
            .SingleOrDefaultAsync(i => i.Id == request.InvitationId && i.FamilyId == request.FamilyId, cancellationToken);
        if (invitation is null)
            return null;
        var now = timeProvider.GetUtcNow().UtcDateTime;
        if (FamilyInvitationViews.StateAt(invitation, now) != FamilyInvitationState.Pending)
            return CommandResponse.Ok();

        invitation.RevokedAt = now;
        await auditService.LogAsync(AuditAction.FamilyInvitationRevoked, AuditTargetType.Family, request.FamilyId,
            new FamilyInvitationAuditDetails(invitation.Id, invitation.Role.ToString()), userId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);
        return CommandResponse.Ok();
    }
}