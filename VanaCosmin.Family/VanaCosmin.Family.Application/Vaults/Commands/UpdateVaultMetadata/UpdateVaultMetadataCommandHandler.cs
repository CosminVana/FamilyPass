using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultMetadata;

public class UpdateVaultMetadataCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService,
    TimeProvider timeProvider)
    : ICommandHandler<UpdateVaultMetadataCommand, CommandResponse<VaultDto>?>
{
    public async Task<CommandResponse<VaultDto>?> Handle(UpdateVaultMetadataCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var membership = await vaultAccess.RequireManageAsync(request.Id, userId, cancellationToken);
        if (membership is null)
            return null;

        var vault = await applicationDbContext.Vaults.SingleOrDefaultAsync(v => v.Id == request.Id, cancellationToken);
        if (vault is null)
            return null;

        var dto = request.Metadata;
        if (!vault.RowVersion.AsSpan().SequenceEqual(dto.RowVersion))
            return await ConflictAsync(request.Id, userId, cancellationToken);
        if (dto.KeyVersion != vault.CurrentKeyVersion)
            return CommandResponse<VaultDto>.Failed([new ValidationFailure(nameof(VaultMetadataUpdateDto.KeyVersion), VaultErrors.KeyVersion)]);

        vault.EncryptedMetadata = dto.EncryptedMetadata;

        await auditService.LogAsync(AuditAction.VaultUpdated, AuditTargetType.Vault, vault.Id,
            new VaultAuditDetails(vault.Type.ToString()), userId, cancellationToken);

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return await ConflictAsync(request.Id, userId, cancellationToken);
        }

        var updated = await ReadAsync(request.Id, userId, cancellationToken);
        return updated is null ? null : CommandResponse<VaultDto>.Ok(updated);
    }

    private async Task<CommandResponse<VaultDto>?> ConflictAsync(Guid vaultId, Guid userId, CancellationToken cancellationToken)
    {
        var current = await ReadAsync(vaultId, userId, cancellationToken);
        return current is null
            ? null
            : CommandResponse<VaultDto>.Failed([new ValidationFailure(VaultErrors.ConflictKey, VaultErrors.Conflict)], current);
    }

    private Task<VaultDto?> ReadAsync(Guid vaultId, Guid userId, CancellationToken cancellationToken) =>
        applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => m.VaultId == vaultId && m.UserId == userId)
            .Select(VaultDto.FromMembership(timeProvider.GetUtcNow().UtcDateTime))
            .SingleOrDefaultAsync(cancellationToken);
}