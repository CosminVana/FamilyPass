using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Folders.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Folders.Commands.CreateFolder;

public class CreateFolderCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService)
    : ICommandHandler<CreateFolderCommand, CommandResponse<FolderDto>?>
{
    public async Task<CommandResponse<FolderDto>?> Handle(CreateFolderCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var membership = await vaultAccess.RequireEditAsync(request.VaultId, userId, cancellationToken);
        if (membership is null)
            return null;

        var dto = request.Folder;
        if (dto.KeyVersion != membership.CurrentKeyVersion)
            return Failed(nameof(FolderWriteDto.KeyVersion), FolderErrors.KeyVersion);

        if (dto.ParentFolderId is { } parentId && !await ParentExistsAsync(request.VaultId, parentId, cancellationToken))
            return Failed(nameof(FolderWriteDto.ParentFolderId), FolderErrors.NoParent);

        if (await applicationDbContext.Folders.AnyAsync(f => f.Id == dto.Id, cancellationToken))
            return Failed(FolderErrors.ConflictKey, FolderErrors.IdTaken);

        var folder = new Folder
        {
            Id = dto.Id,
            VaultId = request.VaultId,
            ParentFolderId = dto.ParentFolderId,
            EncryptedName = dto.EncryptedName,
            KeyVersion = dto.KeyVersion,
        };
        applicationDbContext.Folders.Add(folder);

        await auditService.LogAsync(AuditAction.FolderCreated, AuditTargetType.Folder, folder.Id,
            new FolderAuditDetails(folder.VaultId, folder.ParentFolderId), userId, cancellationToken);

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            if (await applicationDbContext.Folders.AsNoTracking().AnyAsync(f => f.Id == dto.Id, cancellationToken))
                return Failed(FolderErrors.ConflictKey, FolderErrors.IdTaken);
            if (dto.ParentFolderId is { } parent && !await ParentExistsAsync(request.VaultId, parent, cancellationToken))
                return Failed(nameof(FolderWriteDto.ParentFolderId), FolderErrors.NoParent);
            throw;
        }

        return CommandResponse<FolderDto>.Ok(FolderDto.From(folder));
    }

    private Task<bool> ParentExistsAsync(Guid vaultId, Guid parentId, CancellationToken cancellationToken) =>
        applicationDbContext.Folders.AsNoTracking().AnyAsync(f => f.Id == parentId && f.VaultId == vaultId, cancellationToken);

    private static CommandResponse<FolderDto> Failed(string key, string message) =>
        CommandResponse<FolderDto>.Failed([new ValidationFailure(key, message)]);
}