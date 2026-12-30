using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Services;

public static class FamilyRemoval
{
    public static async Task ApplyAsync(
        IApplicationDbContext applicationDbContext,
        IAuditService auditService,
        FamilyEntity family,
        AuditAction action,
        Guid actorUserId,
        CancellationToken cancellationToken)
    {
        var invitations = await applicationDbContext.FamilyInvitations
            .Where(i => i.FamilyId == family.Id)
            .ToListAsync(cancellationToken);
        applicationDbContext.FamilyInvitations.RemoveRange(invitations);
        applicationDbContext.FamilyMembers.RemoveRange(family.Members);
        applicationDbContext.Families.Remove(family);
        await auditService.LogAsync(action, AuditTargetType.Family, family.Id, null, actorUserId, cancellationToken);
    }
}