using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Commands.LeaveVault;

public class LeaveVaultCommandHandler(
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    TimeProvider timeProvider)
    : ICommandHandler<LeaveVaultCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(LeaveVaultCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var member = await applicationDbContext.VaultMembers
            .SingleOrDefaultAsync(m => m.VaultId == request.VaultId && m.UserId == userId
                && (m.ExpiresAt == null || m.ExpiresAt > now), cancellationToken);
        if (member is null)
            return null;
        if (member.Status == VaultMemberStatus.Invited)
        {
            applicationDbContext.VaultMembers.Remove(member);
            await auditService.LogAsync(AuditAction.VaultInvitationDeclined, AuditTargetType.Vault, member.VaultId,
                new VaultMemberAuditDetails(userId, member.Permission.ToString()), userId, cancellationToken);
        }
        else
        {
            var vault = await applicationDbContext.Vaults.SingleAsync(v => v.Id == member.VaultId, cancellationToken);
            if (vault.Type == VaultType.Personal)
                return Failed(VaultErrors.OwnerCannotLeave);
            if (member.Permission == VaultPermission.Manage && member.Status == VaultMemberStatus.Active && member.ExpiresAt is null
                && await VaultRosters.WouldLoseLastManagerAsync(applicationDbContext.VaultMembers, vault.Id, userId, now, cancellationToken,
                    keepOneManager: vault.Type == VaultType.Family))
                return Failed(vault.Type == VaultType.Family ? VaultErrors.FamilyVaultManager : VaultErrors.LastManager);

            await VaultMemberRemoval.ApplyAsync(applicationDbContext, auditService, emailService, vault, member,
                AuditAction.VaultLeft, userId, now, cancellationToken);
        }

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

    private static CommandResponse Failed(string message) =>
        CommandResponse.Failed([new ValidationFailure(nameof(LeaveVaultCommand.VaultId), message)]);
}