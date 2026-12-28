using Cortex.Mediator.Commands;
using FluentValidation.Results;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Queries.GetFamily;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Commands.UpdateFamily;

public class UpdateFamilyCommandHandler(
    IApplicationDbContext applicationDbContext,
    IFamilyAccessService familyAccess,
    IAuditService auditService)
    : ICommandHandler<UpdateFamilyCommand, CommandResponse<FamilyDto>?>
{
    public async Task<CommandResponse<FamilyDto>?> Handle(UpdateFamilyCommand request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await familyAccess.RequireAdminAsync(request.FamilyId, userId, cancellationToken) is null)
            return null;

        var family = await applicationDbContext.Families.SingleOrDefaultAsync(f => f.Id == request.FamilyId, cancellationToken);
        if (family is null)
            return null;
        if (!family.RowVersion.AsSpan().SequenceEqual(request.Family.RowVersion))
            return await ConflictAsync(request, cancellationToken);

        family.Name = request.Family.Name.Trim();
        await auditService.LogAsync(AuditAction.FamilyRenamed, AuditTargetType.Family, family.Id, null, userId, cancellationToken);
        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return await ConflictAsync(request, cancellationToken);
        }

        var updated = await ReadAsync(request, cancellationToken);
        return updated is null ? null : CommandResponse<FamilyDto>.Ok(updated);
    }

    private async Task<CommandResponse<FamilyDto>?> ConflictAsync(UpdateFamilyCommand request, CancellationToken cancellationToken)
    {
        var current = await ReadAsync(request, cancellationToken);
        return current is null
            ? null
            : CommandResponse<FamilyDto>.Failed([new ValidationFailure(FamilyErrors.ConflictKey, FamilyErrors.Conflict)], current);
    }

    private Task<FamilyDto?> ReadAsync(UpdateFamilyCommand request, CancellationToken cancellationToken)
    {
        var query = new GetFamilyQuery { Id = request.FamilyId };
        query.SetExecutingUser(request.User);
        return new GetFamilyQueryHandler(applicationDbContext).Handle(query, cancellationToken);
    }
}