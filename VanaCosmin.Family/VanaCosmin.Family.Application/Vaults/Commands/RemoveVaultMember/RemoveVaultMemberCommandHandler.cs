using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Commands.RemoveVaultMember;

public class RemoveVaultMemberCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService,
    IEmailService emailService,
    TimeProvider timeProvider)
    : ICommandHandler<RemoveVaultMemberCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(RemoveVaultMemberCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireManageAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var vault = await applicationDbContext.Vaults.SingleOrDefaultAsync(v => v.Id == request.VaultId, cancellationToken);
        var member = await applicationDbContext.VaultMembers
            .SingleOrDefaultAsync(m => m.VaultId == request.VaultId && m.UserId == request.UserId
                && (m.ExpiresAt == null || m.ExpiresAt > now), cancellationToken);
        if (vault is null || member is null)
            return null;
        if (member.UserId == userId)
            return Failed(nameof(request.UserId), VaultErrors.UseLeave);
        if (member.UserId == vault.OwnerUserId)
            return Failed(nameof(request.UserId), VaultErrors.OwnerStays);

        if (member.Status == VaultMemberStatus.Invited)
        {
            if (request.Roster is null)
                return Failed(nameof(VaultRosterDto.EncryptedRoster), VaultErrors.Roster);
            if (!VaultRosters.TryApply(vault, request.Roster))
                return Conflict();

            applicationDbContext.VaultMembers.Remove(member);
            await auditService.LogAsync(AuditAction.VaultInvitationCancelled, AuditTargetType.Vault, vault.Id,
                new VaultMemberAuditDetails(member.UserId, member.Permission.ToString()), userId, cancellationToken);
        }
        else
        {
            if (request.Roster is not null && !VaultRosters.TryApply(vault, request.Roster))
                return Conflict();
            if (member.Permission == VaultPermission.Manage && member.Status == VaultMemberStatus.Active && member.ExpiresAt is null
                && await VaultRosters.WouldLoseLastManagerAsync(applicationDbContext.VaultMembers, vault.Id, member.UserId, now, cancellationToken,
                    keepOneManager: vault.Type == VaultType.Family))
                return Failed(nameof(request.UserId), VaultErrors.LastManager);

            await VaultMemberRemoval.ApplyAsync(applicationDbContext, auditService, emailService, vault, member,
                AuditAction.VaultMemberRemoved, userId, now, cancellationToken);
        }

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict();
        }

        return CommandResponse.Ok();
    }

    private static CommandResponse Conflict() =>
        CommandResponse.Failed([new ValidationFailure(VaultErrors.ConflictKey, VaultErrors.RosterChanged)]);

    private static CommandResponse Failed(string key, string message) =>
        CommandResponse.Failed([new ValidationFailure(key, message)]);
}