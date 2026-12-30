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

namespace VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultMember;

public class UpdateVaultMemberCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService,
    TimeProvider timeProvider)
    : ICommandHandler<UpdateVaultMemberCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(UpdateVaultMemberCommand request, CancellationToken cancellationToken)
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

        var dto = request.Update;
        var expiresAt = dto.ExpiresAt?.ToUniversalTime();
        if (vault.Type == VaultType.Personal)
            return Failed(nameof(dto.Permission), VaultErrors.OwnerOfPersonal);
        if (expiresAt is { } end && end <= now)
            return Failed(nameof(dto.ExpiresAt), VaultErrors.ExpiresInPast);

        var staysEnduringManager = dto.Permission == VaultPermission.Manage && expiresAt is null;
        if (member.UserId == vault.OwnerUserId && !staysEnduringManager)
            return Failed(nameof(dto.Permission), VaultErrors.OwnerAccess);
        var wasEnduringManager = member.Permission == VaultPermission.Manage
            && member.Status == VaultMemberStatus.Active
            && member.ExpiresAt is null;
        if (wasEnduringManager && !staysEnduringManager
            && await VaultRosters.WouldLoseLastManagerAsync(applicationDbContext.VaultMembers, vault.Id, member.UserId, now, cancellationToken,
                keepOneManager: vault.Type == VaultType.Family))
            return Failed(nameof(dto.Permission), VaultErrors.LastManager);

        if (!VaultRosters.TryApply(vault, dto))
            return Conflict();

        member.Permission = dto.Permission;
        member.ExpiresAt = expiresAt;

        await auditService.LogAsync(AuditAction.VaultMemberUpdated, AuditTargetType.Vault, vault.Id,
            new VaultMemberUpdateAuditDetails(member.UserId, member.Permission.ToString(), member.ExpiresAt), userId, cancellationToken);

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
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