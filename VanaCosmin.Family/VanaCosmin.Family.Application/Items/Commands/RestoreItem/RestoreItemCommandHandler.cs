using Cortex.Mediator.Commands;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Items.Commands.RestoreItem;

public class RestoreItemCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService)
    : ICommandHandler<RestoreItemCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(RestoreItemCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireEditAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var item = await applicationDbContext.Items
            .FirstOrDefaultAsync(i => i.Id == request.Id && i.VaultId == request.VaultId, cancellationToken);
        if (item is null)
            return null;

        if (item.DeletedAt is null)
            return CommandResponse.Ok();

        item.DeletedAt = null;
        item.DeletedByUserId = null;
        await auditService.LogAsync(AuditAction.ItemRestored, AuditTargetType.Item, item.Id,
            new ItemAuditDetails(item.VaultId, item.Revision), userId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        return CommandResponse.Ok();
    }
}