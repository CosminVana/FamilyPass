using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Common.Crypto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Commands.RotateAccountKeys;

public class RotateAccountKeysCommandHandler(
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    SessionValidator sessionValidator,
    AccountKeyProtector accountKeyProtector,
    TimeProvider timeProvider)
    : ICommandHandler<RotateAccountKeysCommand, CommandResponse<AccountKeyVersionDto>?>
{
    public async Task<CommandResponse<AccountKeyVersionDto>?> Handle(RotateAccountKeysCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var currentSessionId = TokenService.GetSessionId(request.User!.Principal);
        var dto = request.Rotation;
        var now = timeProvider.GetUtcNow().UtcDateTime;

        var keys = await applicationDbContext.UserKeys.Include(k => k.User).SingleOrDefaultAsync(k => k.UserId == userId, cancellationToken);
        if (keys is null)
            return null;
        if (keys.AccountKeyVersion != dto.ExpectedAccountKeyVersion)
            return Conflict(AccountErrors.KeysChanged);

        var newVersion = keys.AccountKeyVersion + 1;
        if (!Ed25519Verifier.Verify(
                dto.PublicSigningKey,
                SignedMessages.PublicKeys(userId, newVersion, dto.PublicEncryptionKey, dto.PublicSigningKey),
                dto.PublicKeySignature))
            return Failed(nameof(AccountKeyRotationDto.PublicKeySignature), AccountErrors.RotationSignature);

        var memberships = await applicationDbContext.VaultMembers
            .Where(m => m.UserId == userId && m.Status == VaultMemberStatus.Active && (m.ExpiresAt == null || m.ExpiresAt > now))
            .ToListAsync(cancellationToken);
        var managed = memberships.Where(m => m.Permission == VaultPermission.Manage).Select(m => m.VaultId).ToHashSet();
        var others = memberships.Where(m => m.Permission != VaultPermission.Manage).ToDictionary(m => m.VaultId);
        var rotations = dto.VaultRotations.GroupBy(r => r.VaultId).ToDictionary(g => g.Key, g => g.First());
        var ownKeys = dto.OwnVaultKeys.GroupBy(o => o.VaultId).ToDictionary(g => g.Key, g => g.First());
        var pending = dto.RotationPendingVaultIds.ToHashSet();
        if (rotations.Count != dto.VaultRotations.Length || !rotations.Keys.ToHashSet().SetEquals(managed)
            || ownKeys.Count != dto.OwnVaultKeys.Length || !ownKeys.Keys.ToHashSet().SetEquals(others.Keys)
            || pending.Count != dto.RotationPendingVaultIds.Length || !pending.SetEquals(others.Keys))
            return Conflict(AccountErrors.RotationVaults);

        foreach (var (vaultId, membership) in others)
        {
            var own = ownKeys[vaultId];
            if (own.KeyVersion != membership.KeyVersion)
                return Conflict(AccountErrors.RotationOwnKey);
            membership.EncryptedVaultKey = own.EncryptedVaultKey;
            membership.WrapType = WrapType.AccountKey;
            membership.GrantedByUserId = null;
            membership.GrantSignature = null;
        }

        var vaults = await applicationDbContext.Vaults
            .Where(v => managed.Contains(v.Id) || others.Keys.Contains(v.Id))
            .ToDictionaryAsync(v => v.Id, cancellationToken);
        foreach (var vaultId in others.Keys)
            vaults[vaultId].RotationPending = true;

        foreach (var (vaultId, entry) in rotations)
        {
            var result = await VaultRotations.ApplyAsync(
                applicationDbContext, vaults[vaultId], entry.Rotation, userId, dto.PublicSigningKey, now, cancellationToken);
            if (result.Failure is { } failure)
                return CommandResponse<AccountKeyVersionDto>.Failed([failure]);
            await auditService.LogAsync(AuditAction.VaultKeyRotated, AuditTargetType.Vault, vaultId,
                new VaultRotationAuditDetails(entry.Rotation.NewKeyVersion, result.ItemCount, result.HolderCount), userId, cancellationToken);
        }

        keys.KdfSalt = dto.NewSalt;
        keys.KdfMemoryKiB = dto.KdfMemoryKiB;
        keys.KdfIterations = dto.KdfIterations;
        keys.EncryptedAccountKey = await accountKeyProtector.ProtectAsync(userId, dto.EncryptedAccountKey, cancellationToken);
        keys.AccountKeyAuthHash = SHA256.HashData(dto.NewAuthKey);
        keys.AccountKeyVersion = newVersion;
        keys.AccountKeyCreatedAt = now;
        keys.MasterPasswordVersion++;
        keys.PublicEncryptionKey = dto.PublicEncryptionKey;
        keys.PublicSigningKey = dto.PublicSigningKey;
        keys.PublicKeySignature = dto.PublicKeySignature;
        keys.EncryptedPrivateEncryptionKey = dto.EncryptedPrivateEncryptionKey;
        keys.EncryptedPrivateSigningKey = dto.EncryptedPrivateSigningKey;
        keys.EncryptedContacts = dto.EncryptedContacts;
        keys.UpdatedAt = now;

        var tokens = await applicationDbContext.RefreshTokens
            .Where(t => t.UserId == userId && t.SessionId != currentSessionId && t.RevokedAt == null)
            .ToListAsync(cancellationToken);
        foreach (var token in tokens)
            token.RevokedAt = now;
        var endedSessions = tokens.Select(t => t.SessionId).Distinct().ToList();

        await auditService.LogAsync(AuditAction.AccountKeysRotated, AuditTargetType.User, userId,
            new AccountRotationAuditDetails(newVersion, rotations.Count, others.Count, others.Count, endedSessions.Count), userId, cancellationToken);

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            return Conflict(VaultErrors.Conflict);
        }

        sessionValidator.Forget(endedSessions);
        await KnownDevices.ForgetOthersAsync(applicationDbContext, userId, currentSessionId, cancellationToken);
        if (keys.User.Email is { } email)
            emailService.Enqueue(EmailTemplates.AccountKeysRotated(email, now));
        return CommandResponse<AccountKeyVersionDto>.Ok(new AccountKeyVersionDto { AccountKeyVersion = newVersion });
    }

    private static CommandResponse<AccountKeyVersionDto> Conflict(string message) =>
        CommandResponse<AccountKeyVersionDto>.Failed([new ValidationFailure(AccountErrors.ConflictKey, message)]);

    private static CommandResponse<AccountKeyVersionDto> Failed(string key, string message) =>
        CommandResponse<AccountKeyVersionDto>.Failed([new ValidationFailure(key, message)]);
}