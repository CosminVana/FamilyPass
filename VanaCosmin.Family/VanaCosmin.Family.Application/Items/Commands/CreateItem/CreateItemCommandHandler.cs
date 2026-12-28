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

namespace VanaCosmin.Family.Application.Items.Commands.CreateItem;

public class CreateItemCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService,
    TimeProvider timeProvider)
    : ICommandHandler<CreateItemCommand, CommandResponse<ItemDto>?>
{
    public async Task<CommandResponse<ItemDto>?> Handle(CreateItemCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var membership = await vaultAccess.RequireEditAsync(request.VaultId, userId, cancellationToken);
        if (membership is null)
            return null;

        var dto = request.Item;
        if (dto.ItemKeyVaultKeyVersion != membership.CurrentKeyVersion)
            return Failed(nameof(ItemWriteDto.ItemKeyVaultKeyVersion), ItemErrors.KeyVersion);

        if (dto.FolderId is { } folderId && !await applicationDbContext.Folders.IsInVaultAsync(folderId, request.VaultId, cancellationToken))
            return Failed(nameof(ItemWriteDto.FolderId), ItemErrors.NoFolder);

        if (await applicationDbContext.Items.AnyAsync(i => i.Id == dto.Id, cancellationToken))
            return Failed(ItemErrors.ConflictKey, ItemErrors.IdTaken);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var item = new Item
        {
            Id = dto.Id,
            VaultId = request.VaultId,
            FolderId = dto.FolderId,
            EncryptedItemKey = dto.EncryptedItemKey,
            ItemKeyVaultKeyVersion = dto.ItemKeyVaultKeyVersion,
            EncryptedPayload = dto.EncryptedPayload,
            Revision = 1,
            CreatedByUserId = userId,
            UpdatedByUserId = userId,
            CreatedAt = now,
            UpdatedAt = now,
        };
        applicationDbContext.Items.Add(item);

        await auditService.LogAsync(AuditAction.ItemCreated, AuditTargetType.Item, item.Id,
            new ItemAuditDetails(item.VaultId, item.Revision), userId, cancellationToken);

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            if (await applicationDbContext.Items.AsNoTracking().AnyAsync(i => i.Id == dto.Id, cancellationToken))
                return Failed(ItemErrors.ConflictKey, ItemErrors.IdTaken);
            if (dto.FolderId is { } folder && !await applicationDbContext.Folders.IsInVaultAsync(folder, request.VaultId, cancellationToken))
                return Failed(nameof(ItemWriteDto.FolderId), ItemErrors.NoFolder);
            throw;
        }

        return CommandResponse<ItemDto>.Ok(ItemDto.From(item));
    }

    private static CommandResponse<ItemDto> Failed(string key, string message) =>
        CommandResponse<ItemDto>.Failed([new ValidationFailure(key, message)]);
}