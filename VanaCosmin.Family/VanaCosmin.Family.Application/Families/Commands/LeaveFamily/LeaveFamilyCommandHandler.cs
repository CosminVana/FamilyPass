using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Commands.LeaveFamily;

public class LeaveFamilyCommandHandler(
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    IEmailService emailService,
    TimeProvider timeProvider)
    : ICommandHandler<LeaveFamilyCommand, CommandResponse<FamilyVaultsDto>?>
{
    public async Task<CommandResponse<FamilyVaultsDto>?> Handle(LeaveFamilyCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var member = await applicationDbContext.FamilyMembers
            .SingleOrDefaultAsync(m => m.FamilyId == request.FamilyId && m.UserId == userId && m.Status == FamilyMemberStatus.Accepted, cancellationToken);
        if (member is null)
            return null;
        if (member.Role == FamilyRole.Owner)
            return Conflict(FamilyErrors.OwnerLeave, []);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var blocking = await FamilyDeparture.BlockingVaultsAsync(applicationDbContext, request.FamilyId, userId, now, cancellationToken);
        if (blocking.Count > 0)
            return Conflict(FamilyErrors.LeaveManagers, [.. blocking]);

        var vaultIds = await FamilyDeparture.LeaveVaultsAsync(applicationDbContext, auditService, emailService, request.FamilyId,
            userId, AuditAction.VaultLeft, userId, now, cancellationToken);
        applicationDbContext.FamilyMembers.Remove(member);
        await auditService.LogAsync(AuditAction.FamilyLeft, AuditTargetType.Family, request.FamilyId,
            new FamilyMemberAuditDetails(userId, member.Role.ToString()), userId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        return CommandResponse<FamilyVaultsDto>.Ok(new FamilyVaultsDto { VaultIds = [.. vaultIds] });
    }

    private static CommandResponse<FamilyVaultsDto> Conflict(string message, Guid[] vaultIds) =>
        CommandResponse<FamilyVaultsDto>.Failed([new ValidationFailure(FamilyErrors.ConflictKey, message)], new FamilyVaultsDto { VaultIds = vaultIds });
}