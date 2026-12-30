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
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Commands.InviteVaultMember;

public class InviteVaultMemberCommandHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    IAuditService auditService,
    IEmailService emailService,
    TimeProvider timeProvider)
    : ICommandHandler<InviteVaultMemberCommand, CommandResponse<VaultMemberDto>?>
{
    public async Task<CommandResponse<VaultMemberDto>?> Handle(InviteVaultMemberCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireManageAsync(request.VaultId, userId, cancellationToken) is null)
            return null;

        var vault = await applicationDbContext.Vaults.SingleOrDefaultAsync(v => v.Id == request.VaultId, cancellationToken);
        if (vault is null)
            return null;

        var dto = request.Invite;
        var now = timeProvider.GetUtcNow().UtcDateTime;
        if (vault.Type == VaultType.Personal)
            return Failed(nameof(VaultInviteDto.UserId), VaultErrors.PersonalNotShared);
        if (vault.Type == VaultType.Family && !await applicationDbContext.FamilyMembers.AnyAsync(m => m.FamilyId == vault.OwnerFamilyId
                && m.UserId == dto.UserId && m.Status == FamilyMemberStatus.Accepted, cancellationToken))
            return Failed(nameof(VaultInviteDto.UserId), VaultErrors.NotFamilyMember);
        if (dto.ExpiresAt is { } expiresAt && expiresAt.ToUniversalTime() <= now)
            return Failed(nameof(VaultInviteDto.ExpiresAt), VaultErrors.ExpiresInPast);

        var invitee = await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => k.UserId == dto.UserId && k.User.EmailConfirmed)
            .Select(k => new { k.User.Email, k.User.DisplayName })
            .SingleOrDefaultAsync(cancellationToken);
        if (invitee?.Email is null)
            return Failed(nameof(VaultInviteDto.UserId), VaultErrors.NoSuchUser);
        if (await applicationDbContext.VaultMembers.AnyAsync(m => m.VaultId == vault.Id && m.UserId == dto.UserId, cancellationToken))
            return Failed(nameof(VaultInviteDto.UserId), VaultErrors.AlreadyMember);

        if (!VaultRosters.TryApply(vault, dto))
            return Conflict();

        var member = new VaultMember
        {
            VaultId = vault.Id,
            UserId = dto.UserId,
            Permission = dto.Permission,
            Status = VaultMemberStatus.Invited,
            InvitedByUserId = userId,
            KeyVersion = vault.CurrentKeyVersion,
            WrapType = WrapType.AccountKey,
            ExpiresAt = dto.ExpiresAt?.ToUniversalTime(),
            CreatedAt = now,
        };
        applicationDbContext.VaultMembers.Add(member);

        await auditService.LogAsync(AuditAction.VaultMemberInvited, AuditTargetType.Vault, vault.Id,
            new VaultMemberAuditDetails(dto.UserId, dto.Permission.ToString()), userId, cancellationToken);

        var inviter = await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => k.UserId == userId)
            .Select(k => k.User.DisplayName ?? k.User.Email)
            .SingleOrDefaultAsync(cancellationToken);
        emailService.Enqueue(EmailTemplates.AddedToVault(invitee.Email, inviter ?? "A Family Vault user"));

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            return Conflict();
        }

        return CommandResponse<VaultMemberDto>.Ok(new VaultMemberDto
        {
            UserId = member.UserId,
            Email = invitee.Email,
            DisplayName = invitee.DisplayName,
            Permission = member.Permission,
            Status = member.Status,
            InvitedByUserId = member.InvitedByUserId,
            ExpiresAt = member.ExpiresAt,
        });
    }

    private static CommandResponse<VaultMemberDto> Conflict() =>
        CommandResponse<VaultMemberDto>.Failed([new ValidationFailure(VaultErrors.ConflictKey, VaultErrors.RosterChanged)]);

    private static CommandResponse<VaultMemberDto> Failed(string key, string message) =>
        CommandResponse<VaultMemberDto>.Failed([new ValidationFailure(key, message)]);
}