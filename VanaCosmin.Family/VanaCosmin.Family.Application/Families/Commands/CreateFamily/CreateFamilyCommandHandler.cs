using Cortex.Mediator.Commands;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Commands.CreateFamily;

public class CreateFamilyCommandHandler(
    IApplicationDbContext applicationDbContext,
    IAuditService auditService,
    TimeProvider timeProvider)
    : ICommandHandler<CreateFamilyCommand, CommandResponse<FamilyDto>>
{
    public async Task<CommandResponse<FamilyDto>> Handle(CreateFamilyCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var family = new FamilyEntity
        {
            Id = Guid.NewGuid(),
            Name = request.Family.Name.Trim(),
            CreatedByUserId = userId,
            CreatedAt = now,
        };
        applicationDbContext.Families.Add(family);
        applicationDbContext.FamilyMembers.Add(new FamilyMember
        {
            FamilyId = family.Id,
            UserId = userId,
            Role = FamilyRole.Owner,
            Status = FamilyMemberStatus.Accepted,
            InvitedByUserId = userId,
            InvitedAt = now,
            JoinedAt = now,
        });

        await auditService.LogAsync(AuditAction.FamilyCreated, AuditTargetType.Family, family.Id, null, userId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        var rowVersion = await applicationDbContext.Families
            .AsNoTracking()
            .Where(f => f.Id == family.Id)
            .Select(f => f.RowVersion)
            .SingleAsync(cancellationToken);
        return CommandResponse<FamilyDto>.Ok(new FamilyDto
        {
            Id = family.Id,
            Name = family.Name,
            MemberCount = 1,
            MyRole = FamilyRole.Owner,
            CreatedAt = now,
            RowVersion = rowVersion,
        });
    }
}