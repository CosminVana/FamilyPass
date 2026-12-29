using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Folders.Services;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Items.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Items.Commands.UpdateItem;

public class UpdateItemCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService,
    ItemsConfig itemsConfig,
    TimeProvider timeProvider)
    : ICommandHandler<UpdateItemCommand, CommandResponse<ItemDto>?>
{
    public async Task<CommandResponse<ItemDto>?> Handle(UpdateItemCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var membership = await vaultAccess.RequireEditAsync(request.VaultId, userId, cancellationToken);
        if (membership is null)
            return null;

        var item = await applicationDbContext.Items
            .FirstOrDefaultAsync(i => i.Id == request.Id && i.VaultId == request.VaultId, cancellationToken);
        if (item is null)
            return null;

        var dto = request.Item;
        if (item.DeletedAt is not null)
            return Failed(nameof(Item.DeletedAt), ItemErrors.InTrash);

        if (!item.RowVersion.AsSpan().SequenceEqual(dto.RowVersion))
            return Conflict(await WithFavoriteAsync(ItemDto.From(item), userId, cancellationToken));

        if (item.ItemKeyVaultKeyVersion != membership.CurrentKeyVersion)
            return Failed(nameof(Item.ItemKeyVaultKeyVersion), ItemErrors.KeyVersion);

        if (dto.Revision != item.Revision + 1)
            return Failed(nameof(ItemUpdateDto.Revision), ItemErrors.Revision);

        if (dto.FolderId is { } folderId && folderId != item.FolderId
            && !await applicationDbContext.Folders.IsInVaultAsync(folderId, request.VaultId, cancellationToken))
            return Failed(nameof(ItemUpdateDto.FolderId), ItemErrors.NoFolder);

        var previousRevision = item.Revision;
        applicationDbContext.ItemRevisions.Add(new ItemRevision
        {
            ItemId = item.Id,
            Revision = previousRevision,
            EncryptedPayload = item.EncryptedPayload,
            CreatedByUserId = item.UpdatedByUserId,
            CreatedAt = item.UpdatedAt,
        });

        var oldestKept = previousRevision - itemsConfig.MaxRevisions + 1;
        var expired = await applicationDbContext.ItemRevisions
            .Where(r => r.ItemId == item.Id && r.Revision < oldestKept)
            .ToListAsync(cancellationToken);
        applicationDbContext.ItemRevisions.RemoveRange(expired);

        item.FolderId = dto.FolderId;
        item.EncryptedPayload = dto.EncryptedPayload;
        item.Revision = dto.Revision;
        item.UpdatedByUserId = userId;
        item.UpdatedAt = timeProvider.GetUtcNow().UtcDateTime;

        await auditService.LogAsync(AuditAction.ItemUpdated, AuditTargetType.Item, item.Id,
            new ItemAuditDetails(item.VaultId, item.Revision), userId, cancellationToken);

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            if (dto.FolderId is { } folder && !await applicationDbContext.Folders.IsInVaultAsync(folder, request.VaultId, cancellationToken))
                return Failed(nameof(ItemUpdateDto.FolderId), ItemErrors.NoFolder);
            var current = await applicationDbContext.Items.AsNoTracking()
                .Where(i => i.Id == request.Id && i.VaultId == request.VaultId)
                .Select(ItemDto.Projection)
                .FirstOrDefaultAsync(cancellationToken);
            if (current is null)
                return null;
            if (current.RowVersion.AsSpan().SequenceEqual(dto.RowVersion))
                throw;
            return Conflict(await WithFavoriteAsync(current, userId, cancellationToken));
        }

        return CommandResponse<ItemDto>.Ok(await WithFavoriteAsync(ItemDto.From(item), userId, cancellationToken));
    }

    private Task<ItemDto> WithFavoriteAsync(ItemDto item, Guid userId, CancellationToken cancellationToken) =>
        applicationDbContext.UserItemPreferences.WithFavoriteAsync(item, userId, cancellationToken);

    private static CommandResponse<ItemDto> Conflict(ItemDto current) =>
        CommandResponse<ItemDto>.Failed([new ValidationFailure(ItemErrors.ConflictKey, ItemErrors.Conflict)], current);

    private static CommandResponse<ItemDto> Failed(string key, string message) =>
        CommandResponse<ItemDto>.Failed([new ValidationFailure(key, message)]);
}