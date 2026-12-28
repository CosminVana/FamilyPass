using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Commands.UpdateOwnVaultKey;

public class UpdateOwnVaultKeyCommandHandler(IApplicationDbContext applicationDbContext, TimeProvider timeProvider)
    : ICommandHandler<UpdateOwnVaultKeyCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(UpdateOwnVaultKeyCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var member = await applicationDbContext.VaultMembers
            .Include(m => m.Vault)
            .SingleOrDefaultAsync(m => m.VaultId == request.VaultId && m.UserId == userId
                && (m.ExpiresAt == null || m.ExpiresAt > now), cancellationToken);
        if (member is null)
            return null;

        if (member.Status != VaultMemberStatus.Active)
            return Failed(nameof(request.VaultId), VaultErrors.NotActive);
        if (request.Key.KeyVersion != member.Vault.CurrentKeyVersion || request.Key.KeyVersion != member.KeyVersion)
            return Failed(nameof(OwnVaultKeyDto.KeyVersion), VaultErrors.KeyVersion);

        member.WrapType = WrapType.AccountKey;
        member.EncryptedVaultKey = request.Key.EncryptedVaultKey;
        member.GrantedByUserId = null;
        member.GrantSignature = null;

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Failed(VaultErrors.ConflictKey, VaultErrors.Conflict);
        }

        return CommandResponse.Ok();
    }

    private static CommandResponse Failed(string key, string message) =>
        CommandResponse.Failed([new ValidationFailure(key, message)]);
}