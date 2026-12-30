using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Dto;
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
            if (vault.OwnerUserId == userId && request.HandOver is null)
                return Failed(VaultErrors.OwnerHandsOver);
            if (request.HandOver is not null && await HandOverAsync(vault, request.HandOver, userId, cancellationToken) is { } refused)
                return refused;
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
            return Conflict();
        }

        return CommandResponse.Ok();
    }

    private async Task<CommandResponse?> HandOverAsync(Vault vault, VaultHandOverDto handOver, Guid userId, CancellationToken cancellationToken)
    {
        if (vault.OwnerUserId != userId)
            return Failed(VaultErrors.NotOwner);
        if (!vault.RowVersion.AsSpan().SequenceEqual(handOver.RowVersion) || handOver.KeyVersion != vault.CurrentKeyVersion)
            return Conflict();

        var newOwner = await applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => m.VaultId == vault.Id
                && m.UserId == handOver.NewOwnerUserId
                && m.UserId != userId
                && m.Permission == VaultPermission.Manage
                && m.Status == VaultMemberStatus.Active
                && m.ExpiresAt == null)
            .Select(m => new { m.UserId, m.User.Email })
            .SingleOrDefaultAsync(cancellationToken);
        if (newOwner is null)
            return Failed(VaultErrors.NewOwner, nameof(VaultHandOverDto.NewOwnerUserId));

        vault.OwnerUserId = newOwner.UserId;
        vault.EncryptedMetadata = handOver.EncryptedMetadata;
        await auditService.LogAsync(AuditAction.VaultOwnershipTransferred, AuditTargetType.Vault, vault.Id,
            new VaultMemberAuditDetails(newOwner.UserId, nameof(VaultPermission.Manage)), userId, cancellationToken);
        if (newOwner.Email is not null)
            emailService.Enqueue(EmailTemplates.VaultOwnershipReceived(newOwner.Email));
        return null;
    }

    private static CommandResponse Conflict() =>
        CommandResponse.Failed([new ValidationFailure(VaultErrors.ConflictKey, VaultErrors.Conflict)]);

    private static CommandResponse Failed(string message, string key = nameof(LeaveVaultCommand.VaultId)) =>
        CommandResponse.Failed([new ValidationFailure(key, message)]);
}