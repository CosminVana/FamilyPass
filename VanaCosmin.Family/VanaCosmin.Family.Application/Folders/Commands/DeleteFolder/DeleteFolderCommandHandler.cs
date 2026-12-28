using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Folders.Commands.DeleteFolder;

public class DeleteFolderCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService)
    : ICommandHandler<DeleteFolderCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(DeleteFolderCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireEditAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var folder = await applicationDbContext.Folders
            .FirstOrDefaultAsync(f => f.Id == request.Id && f.VaultId == request.VaultId, cancellationToken);
        if (folder is null)
            return null;

        var parentId = folder.ParentFolderId;
        var items = await applicationDbContext.Items
            .Where(i => i.FolderId == folder.Id)
            .ToListAsync(cancellationToken);
        foreach (var item in items)
            item.FolderId = parentId;

        var children = await applicationDbContext.Folders
            .Where(f => f.ParentFolderId == folder.Id)
            .ToListAsync(cancellationToken);
        foreach (var child in children)
            child.ParentFolderId = parentId;

        applicationDbContext.Folders.Remove(folder);
        await auditService.LogAsync(AuditAction.FolderDeleted, AuditTargetType.Folder, folder.Id,
            new FolderAuditDetails(folder.VaultId, parentId), userId, cancellationToken);

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            return CommandResponse.Failed([new ValidationFailure(FolderErrors.ConflictKey, FolderErrors.Conflict)]);
        }

        return CommandResponse.Ok();
    }
}