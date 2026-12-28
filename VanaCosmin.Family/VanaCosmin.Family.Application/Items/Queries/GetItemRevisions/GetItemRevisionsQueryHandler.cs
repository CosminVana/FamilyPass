using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;

namespace VanaCosmin.Family.Application.Items.Queries.GetItemRevisions;

public class GetItemRevisionsQueryHandler(IApplicationDbContext applicationDbContext, IVaultAccessService vaultAccess)
    : IQueryHandler<GetItemRevisionsQuery, ItemRevisionDto[]?>
{
    public async Task<ItemRevisionDto[]?> Handle(GetItemRevisionsQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireViewAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var exists = await applicationDbContext.Items
            .AsNoTracking()
            .AnyAsync(i => i.Id == request.Id && i.VaultId == request.VaultId, cancellationToken);
        if (!exists)
            return null;

        return await applicationDbContext.ItemRevisions
            .AsNoTracking()
            .Where(r => r.ItemId == request.Id)
            .OrderByDescending(r => r.Revision)
            .Select(ItemRevisionDto.Projection)
            .ToArrayAsync(cancellationToken);
    }
}