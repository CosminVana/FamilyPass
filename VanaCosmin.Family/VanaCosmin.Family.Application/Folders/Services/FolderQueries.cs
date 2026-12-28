using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Folders.Services;

public static class FolderQueries
{
    public static Task<bool> IsInVaultAsync(this IQueryable<Folder> folders, Guid folderId, Guid vaultId, CancellationToken cancellationToken) =>
        folders.AsNoTracking().AnyAsync(f => f.Id == folderId && f.VaultId == vaultId, cancellationToken);
}