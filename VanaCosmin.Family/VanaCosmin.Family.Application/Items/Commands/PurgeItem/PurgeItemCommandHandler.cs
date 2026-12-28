using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Items.Commands.PurgeItem;

public class PurgeItemCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService)
    : ICommandHandler<PurgeItemCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(PurgeItemCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireEditAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var item = await applicationDbContext.Items
            .FirstOrDefaultAsync(i => i.Id == request.Id && i.VaultId == request.VaultId, cancellationToken);
        if (item is null)
            return null;

        if (item.DeletedAt is null)
            return CommandResponse.Failed([new ValidationFailure(nameof(Item.DeletedAt), ItemErrors.NotInTrash)]);

        applicationDbContext.Items.Remove(item);
        await auditService.LogAsync(AuditAction.ItemPurged, AuditTargetType.Item, item.Id,
            new ItemAuditDetails(item.VaultId, item.Revision), userId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        return CommandResponse.Ok();
    }
}