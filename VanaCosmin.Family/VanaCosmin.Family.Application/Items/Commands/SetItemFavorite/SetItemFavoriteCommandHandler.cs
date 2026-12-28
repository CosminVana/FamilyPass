using Cortex.Mediator.Commands;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Items.Commands.SetItemFavorite;

public class SetItemFavoriteCommandHandler(IApplicationDbContext applicationDbContext, IVaultAccessService vaultAccess)
    : ICommandHandler<SetItemFavoriteCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(SetItemFavoriteCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireViewAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var itemExists = await applicationDbContext.Items
            .AnyAsync(i => i.Id == request.Id && i.VaultId == request.VaultId, cancellationToken);
        if (!itemExists)
            return null;

        var preference = await applicationDbContext.UserItemPreferences
            .FirstOrDefaultAsync(p => p.UserId == userId && p.ItemId == request.Id, cancellationToken);

        if (!request.IsFavorite)
        {
            if (preference is not null)
            {
                applicationDbContext.UserItemPreferences.Remove(preference);
                await SaveAsync(cancellationToken);
            }
            return CommandResponse.Ok();
        }

        if (preference is { IsFavorite: true })
            return CommandResponse.Ok();
        if (preference is null)
            applicationDbContext.UserItemPreferences.Add(new UserItemPreference { UserId = userId, ItemId = request.Id, IsFavorite = true });
        else
            preference.IsFavorite = true;

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            if (await IsFavoriteAsync(userId, request.Id, cancellationToken))
                return CommandResponse.Ok();
            var stillThere = await applicationDbContext.Items.AsNoTracking()
                .AnyAsync(i => i.Id == request.Id && i.VaultId == request.VaultId, cancellationToken);
            if (!stillThere)
                return null;
            throw;
        }

        return CommandResponse.Ok();
    }

    private async Task SaveAsync(CancellationToken cancellationToken)
    {
        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
        }
    }

    private Task<bool> IsFavoriteAsync(Guid userId, Guid itemId, CancellationToken cancellationToken) =>
        applicationDbContext.UserItemPreferences.AsNoTracking()
            .AnyAsync(p => p.UserId == userId && p.ItemId == itemId && p.IsFavorite, cancellationToken);
}