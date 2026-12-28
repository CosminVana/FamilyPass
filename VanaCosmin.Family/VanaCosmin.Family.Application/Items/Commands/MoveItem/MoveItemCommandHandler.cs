using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Folders.Services;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Items.Commands.MoveItem;

public class MoveItemCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService,
    TimeProvider timeProvider)
    : ICommandHandler<MoveItemCommand, CommandResponse<ItemDto>?>
{
    public async Task<CommandResponse<ItemDto>?> Handle(MoveItemCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var item = await applicationDbContext.Items
            .Include(i => i.Revisions)
            .SingleOrDefaultAsync(i => i.Id == request.Id, cancellationToken);
        if (item is null || await vaultAccess.RequireManageAsync(item.VaultId, userId, cancellationToken) is null)
            return null;
        var dto = request.Move;
        if (dto.TargetVaultId == item.VaultId)
            return Failed(nameof(ItemMoveDto.TargetVaultId), ItemErrors.SameVault);
        var target = await vaultAccess.RequireEditAsync(dto.TargetVaultId, userId, cancellationToken);
        if (target is null)
            return null;

        if (item.DeletedAt is not null)
            return Failed(nameof(request.Id), ItemErrors.MoveFromTrash);
        if (dto.ItemKeyVaultKeyVersion != target.CurrentKeyVersion)
            return Failed(nameof(ItemMoveDto.ItemKeyVaultKeyVersion), ItemErrors.KeyVersion);
        if (dto.FolderId is { } folderId && !await applicationDbContext.Folders.IsInVaultAsync(folderId, dto.TargetVaultId, cancellationToken))
            return Failed(nameof(ItemMoveDto.FolderId), ItemErrors.NoFolder);
        if (dto.Revision != item.Revision)
            return Failed(ItemErrors.ConflictKey, ItemErrors.Conflict);

        var sourceVaultId = item.VaultId;
        var now = timeProvider.GetUtcNow().UtcDateTime;
        item.VaultId = dto.TargetVaultId;
        item.FolderId = dto.FolderId;
        item.EncryptedItemKey = dto.EncryptedItemKey;
        item.ItemKeyVaultKeyVersion = dto.ItemKeyVaultKeyVersion;
        item.EncryptedPayload = dto.EncryptedPayload;
        item.Revision = 1;
        item.UpdatedByUserId = userId;
        item.UpdatedAt = now;

        foreach (var revision in item.Revisions.ToList())
            applicationDbContext.ItemRevisions.Remove(revision);

        var targetMembers = applicationDbContext.VaultMembers
            .Where(m => m.VaultId == dto.TargetVaultId && (m.ExpiresAt == null || m.ExpiresAt > now))
            .Select(m => m.UserId);
        var orphaned = await applicationDbContext.UserItemPreferences
            .Where(p => p.ItemId == item.Id && !targetMembers.Contains(p.UserId))
            .ToListAsync(cancellationToken);
        foreach (var preference in orphaned)
            applicationDbContext.UserItemPreferences.Remove(preference);

        await auditService.LogAsync(AuditAction.ItemMoved, AuditTargetType.Item, item.Id,
            new ItemMoveAuditDetails(sourceVaultId, item.VaultId), userId, cancellationToken);

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            return Failed(ItemErrors.ConflictKey, ItemErrors.Conflict);
        }

        var isFavorite = await applicationDbContext.UserItemPreferences
            .AnyAsync(p => p.ItemId == item.Id && p.UserId == userId && p.IsFavorite, cancellationToken);
        return CommandResponse<ItemDto>.Ok(ItemDto.From(item) with { IsFavorite = isFavorite });
    }

    private static CommandResponse<ItemDto> Failed(string key, string message) =>
        CommandResponse<ItemDto>.Failed([new ValidationFailure(key, message)]);
}