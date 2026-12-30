using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Commands.AcceptVaultInvitation;

public class AcceptVaultInvitationCommandHandler(
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    TimeProvider timeProvider)
    : ICommandHandler<AcceptVaultInvitationCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(AcceptVaultInvitationCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var member = await applicationDbContext.VaultMembers
            .SingleOrDefaultAsync(m => m.VaultId == request.VaultId && m.UserId == userId
                && (m.ExpiresAt == null || m.ExpiresAt > now), cancellationToken);
        if (member is null)
            return null;
        if (member.Status != VaultMemberStatus.Invited)
            return CommandResponse.Failed([new ValidationFailure(nameof(request.VaultId), VaultErrors.NotInvited)]);
        if (member.CreatedAt <= VaultInvitations.OpenSince(now))
            return null;

        member.Status = VaultMemberStatus.PendingKey;
        await auditService.LogAsync(AuditAction.VaultInvitationAccepted, AuditTargetType.Vault, member.VaultId,
            new VaultMemberAuditDetails(userId, member.Permission.ToString()), userId, cancellationToken);

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return CommandResponse.Failed([new ValidationFailure(VaultErrors.ConflictKey, VaultErrors.Conflict)]);
        }

        return CommandResponse.Ok();
    }
}