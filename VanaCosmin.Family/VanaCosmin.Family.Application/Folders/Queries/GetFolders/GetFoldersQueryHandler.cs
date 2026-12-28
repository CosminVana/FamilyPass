using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Folders.Dto;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;

namespace VanaCosmin.Family.Application.Folders.Queries.GetFolders;

public class GetFoldersQueryHandler(IApplicationDbContext applicationDbContext, IVaultAccessService vaultAccess)
    : IQueryHandler<GetFoldersQuery, FolderDto[]?>
{
    public async Task<FolderDto[]?> Handle(GetFoldersQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireViewAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        return await applicationDbContext.Folders
            .AsNoTracking()
            .Where(f => f.VaultId == request.VaultId)
            .OrderBy(f => f.Id)
            .Select(FolderDto.Projection)
            .ToArrayAsync(cancellationToken);
    }
}