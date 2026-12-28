using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Items.Services;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Application.Items.Queries.GetItems;

public class GetItemsQueryHandler(IApplicationDbContext applicationDbContext, IVaultAccessService vaultAccess, ItemsConfig itemsConfig)
    : IQueryHandler<GetItemsQuery, ItemDto[]?>
{
    public async Task<ItemDto[]?> Handle(GetItemsQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireViewAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var items = await applicationDbContext.Items
            .AsNoTracking()
            .Where(i => i.VaultId == request.VaultId && (i.DeletedAt != null) == request.Deleted)
            .OrderBy(i => i.CreatedAt)
            .ThenBy(i => i.Id)
            .Select(ItemDto.Projection)
            .ToArrayAsync(cancellationToken);
        var favorites = await applicationDbContext.UserItemPreferences
            .FavoriteItemIdsAsync(userId, request.VaultId, cancellationToken);

        return [.. items.Select(i => i.WithPurgeAt(itemsConfig.TrashRetentionDays) with { IsFavorite = favorites.Contains(i.Id) })];
    }
}