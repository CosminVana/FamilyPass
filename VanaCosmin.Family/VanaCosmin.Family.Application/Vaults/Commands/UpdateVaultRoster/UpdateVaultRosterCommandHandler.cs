using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultRoster;

public class UpdateVaultRosterCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService)
    : ICommandHandler<UpdateVaultRosterCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(UpdateVaultRosterCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireManageAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var vault = await applicationDbContext.Vaults.SingleOrDefaultAsync(v => v.Id == request.VaultId, cancellationToken);
        if (vault is null)
            return null;
        if (vault.Type == VaultType.Personal)
            return CommandResponse.Failed([new ValidationFailure(nameof(request.Roster), VaultErrors.OwnerOfPersonal)]);
        if (!VaultRosters.TryApply(vault, request.Roster))
            return Conflict();

        await auditService.LogAsync(AuditAction.VaultRosterUpdated, AuditTargetType.Vault, vault.Id,
            new VaultRosterAuditDetails(vault.RosterVersion), userId, cancellationToken);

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
}