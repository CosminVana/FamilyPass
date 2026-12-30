using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Services;

public static class FamilyOwnershipTransfer
{
    public static async Task ApplyAsync(
        IApplicationDbContext applicationDbContext,
        IAuditService auditService,
        IEmailService emailService,
        FamilyMember owner,
        FamilyMember next,
        AuditAction action,
        Guid actorUserId,
        CancellationToken cancellationToken)
    {
        owner.Role = FamilyRole.Admin;
        await applicationDbContext.SaveChangesAsync(cancellationToken);
        next.Role = FamilyRole.Owner;
        await auditService.LogAsync(action, AuditTargetType.Family, owner.FamilyId,
            new FamilyMemberAuditDetails(next.UserId, nameof(FamilyRole.Owner)), actorUserId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        if (next.User.Email is { } email)
            emailService.Enqueue(EmailTemplates.FamilyOwnershipReceived(email, owner.Family.Name));
    }
}