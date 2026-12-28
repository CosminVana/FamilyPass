using Cortex.Mediator.Queries;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Users.Dto;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Users.Queries.LookupUser;

public class LookupUserQueryHandler(
    IApplicationDbContext applicationDbContext,
    ILookupNormalizer lookupNormalizer,
    IAuditService auditService)
    : IQueryHandler<LookupUserQuery, UserPublicKeysDto?>
{
    public async Task<UserPublicKeysDto?> Handle(LookupUserQuery request, CancellationToken cancellationToken)
    {
        var callerId = request.User.RequireUserId();
        var normalizedEmail = lookupNormalizer.NormalizeEmail(request.Email.Trim());

        var result = await applicationDbContext.UserKeys
            .AsNoTracking()
            .Where(k => k.User.NormalizedEmail == normalizedEmail && k.User.EmailConfirmed)
            .Select(UserPublicKeysDto.Projection)
            .FirstOrDefaultAsync(cancellationToken);

        await auditService.LogAsync(AuditAction.UserLookup, AuditTargetType.User, result?.UserId,
            new UserLookupAuditDetails(result is not null), callerId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);

        return result;
    }
}