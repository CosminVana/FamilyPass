using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Commands.DeleteFamily;

public class DeleteFamilyCommandHandler(
    IApplicationDbContext applicationDbContext,
    IFamilyAccessService familyAccess,
    IAuditService auditService)
    : ICommandHandler<DeleteFamilyCommand, CommandResponse<FamilyVaultsDto>?>
{
    public async Task<CommandResponse<FamilyVaultsDto>?> Handle(DeleteFamilyCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await familyAccess.RequireOwnerAsync(request.FamilyId, userId, cancellationToken) is null)
            return null;

        var vaultIds = await applicationDbContext.Vaults
            .Where(v => v.OwnerFamilyId == request.FamilyId)
            .Select(v => v.Id)
            .ToArrayAsync(cancellationToken);
        if (vaultIds.Length > 0)
            return CommandResponse<FamilyVaultsDto>.Failed(
                [new ValidationFailure(FamilyErrors.ConflictKey, FamilyErrors.DeleteVaults)],
                new FamilyVaultsDto { VaultIds = vaultIds });

        var family = await applicationDbContext.Families
            .Include(f => f.Members)
            .SingleOrDefaultAsync(f => f.Id == request.FamilyId, cancellationToken);
        if (family is null)
            return null;

        var invitations = await applicationDbContext.FamilyInvitations
            .Where(i => i.FamilyId == request.FamilyId)
            .ToListAsync(cancellationToken);
        applicationDbContext.FamilyInvitations.RemoveRange(invitations);
        applicationDbContext.FamilyMembers.RemoveRange(family.Members);
        applicationDbContext.Families.Remove(family);
        await auditService.LogAsync(AuditAction.FamilyDeleted, AuditTargetType.Family, request.FamilyId, null, userId, cancellationToken);
        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            if (!await applicationDbContext.Vaults.AnyAsync(v => v.OwnerFamilyId == request.FamilyId, cancellationToken))
                throw;
            return CommandResponse<FamilyVaultsDto>.Failed([new ValidationFailure(FamilyErrors.ConflictKey, FamilyErrors.DeleteVaults)], new FamilyVaultsDto());
        }

        return CommandResponse<FamilyVaultsDto>.Ok(new FamilyVaultsDto());
    }
}