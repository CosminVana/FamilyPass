using Cortex.Mediator.Commands;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Items.Commands.TrashItem;

public class TrashItemCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService,
    TimeProvider timeProvider)
    : ICommandHandler<TrashItemCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(TrashItemCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireEditAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var item = await applicationDbContext.Items
            .FirstOrDefaultAsync(i => i.Id == request.Id && i.VaultId == request.VaultId, cancellationToken);
        if (item is null)
            return null;

        if (item.DeletedAt is not null)
            return CommandResponse.Ok();

        item.DeletedAt = timeProvider.GetUtcNow().UtcDateTime;
        item.DeletedByUserId = userId;
        await auditService.LogAsync(AuditAction.ItemTrashed, AuditTargetType.Item, item.Id,
            new ItemAuditDetails(item.VaultId, item.Revision), userId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        return CommandResponse.Ok();
    }
}