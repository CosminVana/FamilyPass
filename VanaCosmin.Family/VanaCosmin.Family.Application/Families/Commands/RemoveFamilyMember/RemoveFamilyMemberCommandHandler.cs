using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Commands.RemoveFamilyMember;

public class RemoveFamilyMemberCommandHandler(
    IApplicationDbContext applicationDbContext,
    IFamilyAccessService familyAccess,
    IAuditService auditService,
    IEmailService emailService,
    TimeProvider timeProvider)
    : ICommandHandler<RemoveFamilyMemberCommand, CommandResponse<FamilyMemberRemovalDto>?>
{
    public async Task<CommandResponse<FamilyMemberRemovalDto>?> Handle(RemoveFamilyMemberCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await familyAccess.RequireAdminAsync(request.FamilyId, userId, cancellationToken) is null)
            return null;

        var member = await applicationDbContext.FamilyMembers
            .Include(m => m.Family)
            .SingleOrDefaultAsync(m => m.FamilyId == request.FamilyId && m.UserId == request.UserId, cancellationToken);
        if (member is null)
            return null;
        if (member.Role == FamilyRole.Owner)
            return Failed(FamilyErrors.RemoveOwner);
        if (member.UserId == userId)
            return Failed(FamilyErrors.RemoveSelf);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        if ((await FamilyDeparture.BlockingVaultsAsync(applicationDbContext, request.FamilyId, member.UserId, now, cancellationToken)).Count > 0)
            return Failed(Vaults.VaultErrors.FamilyVaultManager);

        var vaultIds = await FamilyDeparture.LeaveVaultsAsync(applicationDbContext, auditService, emailService, request.FamilyId,
            member.UserId, AuditAction.VaultMemberRemoved, userId, now, cancellationToken);

        applicationDbContext.FamilyMembers.Remove(member);
        await auditService.LogAsync(AuditAction.FamilyMemberRemoved, AuditTargetType.Family, request.FamilyId,
            new FamilyMemberAuditDetails(member.UserId, member.Role.ToString()), userId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        var email = await applicationDbContext.UserKeys
            .Where(k => k.UserId == member.UserId)
            .Select(k => k.User.Email)
            .SingleOrDefaultAsync(cancellationToken);
        if (email is not null)
            emailService.Enqueue(EmailTemplates.RemovedFromFamily(email, member.Family.Name));

        return CommandResponse<FamilyMemberRemovalDto>.Ok(new FamilyMemberRemovalDto { VaultIds = [.. vaultIds] });
    }

    private static CommandResponse<FamilyMemberRemovalDto> Failed(string message) =>
        CommandResponse<FamilyMemberRemovalDto>.Failed([new ValidationFailure(string.Empty, message)]);
}