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

namespace VanaCosmin.Family.Application.Families.Commands.UpdateFamilyMember;

public class UpdateFamilyMemberCommandHandler(
    IApplicationDbContext applicationDbContext,
    IFamilyAccessService familyAccess,
    IAuditService auditService)
    : ICommandHandler<UpdateFamilyMemberCommand, CommandResponse?>
{
    public async Task<CommandResponse?> Handle(UpdateFamilyMemberCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await familyAccess.RequireAdminAsync(request.FamilyId, userId, cancellationToken) is null)
            return null;

        var member = await applicationDbContext.FamilyMembers
            .SingleOrDefaultAsync(m => m.FamilyId == request.FamilyId && m.UserId == request.UserId
                && m.Status == FamilyMemberStatus.Accepted, cancellationToken);
        if (member is null)
            return null;
        if (member.Role == FamilyRole.Owner)
            return CommandResponse.Failed([new ValidationFailure(nameof(FamilyMemberUpdateDto.Role), FamilyErrors.OwnerRole)]);
        if (member.Role == request.Member.Role)
            return CommandResponse.Ok();

        member.Role = request.Member.Role;
        await auditService.LogAsync(AuditAction.FamilyMemberRoleChanged, AuditTargetType.Family, request.FamilyId,
            new FamilyMemberAuditDetails(member.UserId, member.Role.ToString()), userId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);
        return CommandResponse.Ok();
    }
}