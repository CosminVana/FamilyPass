using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Commands.RotateVault;

public class RotateVaultCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService,
    IEmailService emailService,
    TimeProvider timeProvider)
    : ICommandHandler<RotateVaultCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(RotateVaultCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireManageAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var dto = request.Rotation;
        var vault = await applicationDbContext.Vaults.SingleOrDefaultAsync(v => v.Id == request.VaultId, cancellationToken);
        if (vault is null)
            return null;

        var signingKey = await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => k.UserId == userId)
            .Select(k => k.PublicSigningKey)
            .SingleAsync(cancellationToken);
        var result = await VaultRotations.ApplyAsync(
            applicationDbContext, vault, dto, userId, signingKey, timeProvider.GetUtcNow().UtcDateTime, cancellationToken);
        if (result.Failure is { } failure)
            return CommandResponse.Failed([failure]);

        await auditService.LogAsync(AuditAction.VaultKeyRotated, AuditTargetType.Vault, vault.Id,
            new VaultRotationAuditDetails(dto.NewKeyVersion, result.ItemCount, result.HolderCount), userId, cancellationToken);

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            return CommandResponse.Failed([new ValidationFailure(VaultErrors.ConflictKey, VaultErrors.Conflict)]);
        }

        await NotifyMembersAsync(vault.Id, userId, cancellationToken);
        return CommandResponse.Ok();
    }

    private async Task NotifyMembersAsync(Guid vaultId, Guid rotatedByUserId, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var rotatedBy = await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => k.UserId == rotatedByUserId)
            .Select(k => k.User.DisplayName ?? k.User.Email)
            .SingleOrDefaultAsync(cancellationToken) ?? "A manager";
        var recipients = await applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => m.VaultId == vaultId
                && m.UserId != rotatedByUserId
                && m.Status == VaultMemberStatus.Active
                && (m.ExpiresAt == null || m.ExpiresAt > now))
            .Select(m => m.User.Email)
            .ToListAsync(cancellationToken);

        foreach (var email in recipients.OfType<string>())
            emailService.Enqueue(EmailTemplates.VaultKeyRotated(email, rotatedBy, now));
    }
}