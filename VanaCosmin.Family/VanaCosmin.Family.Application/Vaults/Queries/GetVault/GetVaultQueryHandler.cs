using Cortex.Mediator.Queries;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Services;

namespace VanaCosmin.Family.Application.Vaults.Queries.GetVault;

public class GetVaultQueryHandler(
    IApplicationDbContext applicationDbContext,
    IVaultAccessService vaultAccess,
    TimeProvider timeProvider)
    : IQueryHandler<GetVaultQuery, VaultDto?>
{
    public async Task<VaultDto?> Handle(GetVaultQuery request, CancellationToken cancellationToken)
    {
        var userId = request.User.RequireUserId();
        if (await vaultAccess.RequireViewAsync(request.Id, userId, cancellationToken) is null)
            return null;

        return await applicationDbContext.VaultMembers
            .AsNoTracking()
            .Where(m => m.VaultId == request.Id && m.UserId == userId)
            .Select(VaultDto.FromMembership(timeProvider.GetUtcNow().UtcDateTime))
            .SingleOrDefaultAsync(cancellationToken);
    }
}