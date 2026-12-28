using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Commands.DeleteVault;

public class DeleteVaultCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService)
    : ICommandHandler<DeleteVaultCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(DeleteVaultCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var membership = await vaultAccess.RequireManageAsync(request.Id, userId, cancellationToken);
        if (membership is null)
            return null;

        var vault = await applicationDbContext.Vaults.SingleOrDefaultAsync(v => v.Id == request.Id, cancellationToken);
        if (vault is null)
            return null;

        if (vault.Type == VaultType.Personal && vault.OwnerUserId != userId)
            throw new ForbiddenException();

        applicationDbContext.Vaults.Remove(vault);

        await auditService.LogAsync(AuditAction.VaultDeleted, AuditTargetType.Vault, vault.Id,
            new VaultAuditDetails(vault.Type.ToString()), userId, cancellationToken);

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