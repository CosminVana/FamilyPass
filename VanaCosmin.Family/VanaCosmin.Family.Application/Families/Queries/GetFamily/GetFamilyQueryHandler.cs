using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Queries.GetFamily;

public class GetFamilyQueryHandler(IApplicationDbContext applicationDbContext) : IQueryHandler<GetFamilyQuery, FamilyDto?>
{
    public Task<FamilyDto?> Handle(GetFamilyQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        return applicationDbContext.FamilyMembers
            .AsNoTracking()
            .Where(m => m.FamilyId == request.Id && m.UserId == userId && m.Status == FamilyMemberStatus.Accepted)
            .Select(m => new FamilyDto
            {
                Id = m.FamilyId,
                Name = m.Family.Name,
                MemberCount = m.Family.Members.Count(other => other.Status == FamilyMemberStatus.Accepted),
                MyRole = m.Role,
                CreatedAt = m.Family.CreatedAt,
                RowVersion = m.Family.RowVersion,
            })
            .SingleOrDefaultAsync(cancellationToken);
    }
}