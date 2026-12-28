using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Common.Crypto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Commands.ConfirmVaultMember;

public class ConfirmVaultMemberCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService,
    IEmailService emailService,
    TimeProvider timeProvider)
    : ICommandHandler<ConfirmVaultMemberCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(ConfirmVaultMemberCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var membership = await vaultAccess.RequireManageAsync(request.VaultId, userId, cancellationToken);
        if (membership is null)
            return null;

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var member = await applicationDbContext.VaultMembers
            .SingleOrDefaultAsync(m => m.VaultId == request.VaultId && m.UserId == request.UserId
                && (m.ExpiresAt == null || m.ExpiresAt > now), cancellationToken);
        if (member is null)
            return null;

        var dto = request.Key;
        if (member.Status != VaultMemberStatus.PendingKey)
            return Failed(nameof(request.UserId), VaultErrors.NotPendingKey);
        if (dto.KeyVersion != membership.CurrentKeyVersion)
            return Failed(nameof(VaultMemberKeyDto.KeyVersion), VaultErrors.KeyVersion);

        var keys = await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => k.UserId == member.UserId || k.UserId == userId)
            .Select(k => new { k.UserId, k.PublicEncryptionKey, k.PublicSigningKey, k.User.Email })
            .ToListAsync(cancellationToken);
        var recipient = keys.SingleOrDefault(k => k.UserId == member.UserId);
        var granter = keys.SingleOrDefault(k => k.UserId == userId);
        if (recipient is null || granter is null)
            return Failed(nameof(request.UserId), VaultErrors.NoSuchUser);

        var message = SignedMessages.Grant(member.VaultId, dto.KeyVersion, member.UserId, recipient.PublicEncryptionKey, dto.EncryptedVaultKey);
        if (!Ed25519Verifier.Verify(granter.PublicSigningKey, message, dto.GrantSignature))
            return Failed(nameof(VaultMemberKeyDto.GrantSignature), VaultErrors.GrantSignature);

        member.Status = VaultMemberStatus.Active;
        member.KeyVersion = dto.KeyVersion;
        member.WrapType = WrapType.SealedBox;
        member.EncryptedVaultKey = dto.EncryptedVaultKey;
        member.GrantedByUserId = userId;
        member.GrantSignature = dto.GrantSignature;

        await auditService.LogAsync(AuditAction.VaultMemberConfirmed, AuditTargetType.Vault, member.VaultId,
            new VaultMemberAuditDetails(member.UserId, member.Permission.ToString()), userId, cancellationToken);
        if (recipient.Email is not null)
            emailService.Enqueue(EmailTemplates.VaultAccessGranted(recipient.Email));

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