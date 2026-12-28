using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Items.Services;

public static class ItemFavorites
{
    public static async Task<HashSet<Guid>> FavoriteItemIdsAsync(
        this IQueryable<UserItemPreference> preferences, Guid userId, Guid vaultId, CancellationToken cancellationToken)
    {
        var ids = await preferences
            .Where(p => p.UserId == userId && p.IsFavorite && p.Item.VaultId == vaultId)
            .Select(p => p.ItemId)
            .ToListAsync(cancellationToken);
        return [.. ids];
    }

    public static async Task<ItemDto> WithFavoriteAsync(
        this IQueryable<UserItemPreference> preferences, ItemDto item, Guid userId, CancellationToken cancellationToken) =>
        item with
        {
            IsFavorite = await preferences.AnyAsync(
                p => p.UserId == userId && p.ItemId == item.Id && p.IsFavorite, cancellationToken),
        };
}