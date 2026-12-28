using Cortex.Mediator.Commands;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Items.Commands.EmptyTrash;

public class EmptyTrashCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService)
    : ICommandHandler<EmptyTrashCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(EmptyTrashCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireEditAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var trashed = await applicationDbContext.Items
            .Where(i => i.VaultId == request.VaultId && i.DeletedAt != null)
            .ToListAsync(cancellationToken);
        foreach (var item in trashed)
        {
            applicationDbContext.Items.Remove(item);
            await auditService.LogAsync(AuditAction.ItemPurged, AuditTargetType.Item, item.Id,
                new ItemAuditDetails(item.VaultId, item.Revision), userId, cancellationToken);
        }

        if (trashed.Count > 0)
            await applicationDbContext.SaveChangesAsync(cancellationToken);

        return CommandResponse.Ok();
    }
}