using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Vaults.Commands.CreateVault;

public class CreateVaultCommandHandler(
    IApplicationDbContext applicationDbContext,
    IFamilyAccessService familyAccess,
    IAuditService auditService,
    RegistrationIdReservations idReservations,
    TimeProvider timeProvider)
    : ICommandHandler<CreateVaultCommand, CommandResponse<VaultDto>?>
{
    public async Task<CommandResponse<VaultDto>?> Handle(CreateVaultCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var dto = request.Vault;
        var isFamily = dto.Type == VaultType.Family;
        if (isFamily && await familyAccess.RequireAdminAsync(dto.FamilyId!.Value, userId, cancellationToken) is null)
            return null;

        if (await idReservations.IsReservedAsync(dto.Id, cancellationToken)
            || await applicationDbContext.Vaults.AnyAsync(v => v.Id == dto.Id, cancellationToken))
            return IdTaken();

        var now = timeProvider.GetUtcNow().UtcDateTime;
        applicationDbContext.Vaults.Add(new Vault
        {
            Id = dto.Id,
            Type = isFamily ? VaultType.Family : VaultType.Shared,
            OwnerUserId = isFamily ? null : userId,
            OwnerFamilyId = isFamily ? dto.FamilyId : null,
            EncryptedMetadata = dto.EncryptedMetadata,
            EncryptedRoster = dto.EncryptedRoster,
            RosterVersion = VaultErrors.InitialVersion,
            CurrentKeyVersion = VaultErrors.InitialVersion,
            CreatedAt = now,
        });
        applicationDbContext.VaultMembers.Add(new VaultMember
        {
            VaultId = dto.Id,
            UserId = userId,
            Permission = VaultPermission.Manage,
            Status = VaultMemberStatus.Active,
            InvitedByUserId = userId,
            KeyVersion = VaultErrors.InitialVersion,
            WrapType = WrapType.AccountKey,
            EncryptedVaultKey = dto.OwnVaultKey,
            CreatedAt = now,
        });

        await auditService.LogAsync(AuditAction.VaultCreated, AuditTargetType.Vault, dto.Id,
            new VaultAuditDetails(isFamily ? nameof(VaultType.Family) : nameof(VaultType.Shared)), userId, cancellationToken);

        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            if (await applicationDbContext.Vaults.AsNoTracking().AnyAsync(v => v.Id == dto.Id, cancellationToken))
                return IdTaken();
            throw;
        }

        var created = await applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => m.VaultId == dto.Id && m.UserId == userId)
            .Select(VaultDto.FromMembership(now))
            .SingleAsync(cancellationToken);
        return CommandResponse<VaultDto>.Ok(created);
    }

    private static CommandResponse<VaultDto> IdTaken() =>
        CommandResponse<VaultDto>.Failed([new ValidationFailure(VaultErrors.ConflictKey, VaultErrors.IdTaken)]);
}