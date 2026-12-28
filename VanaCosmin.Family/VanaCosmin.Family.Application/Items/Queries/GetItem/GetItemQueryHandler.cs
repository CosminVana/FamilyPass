using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Items.Services;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Application.Items.Queries.GetItem;

public class GetItemQueryHandler(IApplicationDbContext applicationDbContext, IVaultAccessService vaultAccess, ItemsConfig itemsConfig)
    : IQueryHandler<GetItemQuery, ItemDto?>
{
    public async Task<ItemDto?> Handle(GetItemQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireViewAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var item = await applicationDbContext.Items
            .AsNoTracking()
            .Where(i => i.Id == request.Id && i.VaultId == request.VaultId)
            .Select(ItemDto.Projection)
            .FirstOrDefaultAsync(cancellationToken);

        if (item is null)
            return null;

        return await applicationDbContext.UserItemPreferences
            .WithFavoriteAsync(item.WithPurgeAt(itemsConfig.TrashRetentionDays), userId, cancellationToken);
    }
}