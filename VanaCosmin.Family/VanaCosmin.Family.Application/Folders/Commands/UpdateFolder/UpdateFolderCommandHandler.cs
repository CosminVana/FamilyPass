using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Folders.Dto;
using VanaCosmin.Family.Application.Folders.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Folders.Commands.UpdateFolder;

public class UpdateFolderCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService)
    : ICommandHandler<UpdateFolderCommand, CommandResponse<FolderDto>?>
{
    public async Task<CommandResponse<FolderDto>?> Handle(UpdateFolderCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var membership = await vaultAccess.RequireEditAsync(request.VaultId, userId, cancellationToken);
        if (membership is null)
            return null;

        var folders = await applicationDbContext.Folders
            .Where(f => f.VaultId == request.VaultId)
            .ToListAsync(cancellationToken);
        var folder = folders.Find(f => f.Id == request.Id);
        if (folder is null)
            return null;

        var dto = request.Folder;
        if (!folder.RowVersion.AsSpan().SequenceEqual(dto.RowVersion))
            return Conflict(FolderDto.From(folder));

        if (dto.KeyVersion != membership.CurrentKeyVersion)
            return Failed(nameof(FolderUpdateDto.KeyVersion), FolderErrors.KeyVersion);

        if (dto.ParentFolderId is { } parentId && parentId != folder.ParentFolderId)
        {
            var parents = folders.ToDictionary(f => f.Id, f => f.ParentFolderId);
            if (!parents.ContainsKey(parentId))
                return Failed(nameof(FolderUpdateDto.ParentFolderId), FolderErrors.NoParent);
            if (FolderHierarchy.CreatesCycle(parents, folder.Id, parentId))
                return Failed(nameof(FolderUpdateDto.ParentFolderId), FolderErrors.Cycle);

            foreach (var ancestorId in FolderHierarchy.PathToRoot(parents, parentId))
                applicationDbContext.Folders.Update(folders.First(f => f.Id == ancestorId));
        }

        folder.ParentFolderId = dto.ParentFolderId;
        folder.EncryptedName = dto.EncryptedName;
        folder.KeyVersion = dto.KeyVersion;

        await auditService.LogAsync(AuditAction.FolderUpdated, AuditTargetType.Folder, folder.Id,
            new FolderAuditDetails(folder.VaultId, folder.ParentFolderId), userId, cancellationToken);

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            var current = await applicationDbContext.Folders.AsNoTracking()
                .Where(f => f.Id == request.Id && f.VaultId == request.VaultId)
                .Select(FolderDto.Projection)
                .FirstOrDefaultAsync(cancellationToken);
            return current is null ? null : Conflict(current);
        }

        return CommandResponse<FolderDto>.Ok(FolderDto.From(folder));
    }

    private static CommandResponse<FolderDto> Conflict(FolderDto current) =>
        CommandResponse<FolderDto>.Failed([new ValidationFailure(FolderErrors.ConflictKey, FolderErrors.Conflict)], current);

    private static CommandResponse<FolderDto> Failed(string key, string message) =>
        CommandResponse<FolderDto>.Failed([new ValidationFailure(key, message)]);
}