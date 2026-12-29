using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Services;

public class UnconfirmedAccountRemover(UserManager<ApplicationUser> userManager, IApplicationDbContext applicationDbContext)
{
    public async Task<bool> RemoveWithinTransactionAsync(Guid userId, CancellationToken cancellationToken)
    {
        await AccountAuditTrail.AnonymizeAsync(applicationDbContext, userId, cancellationToken);
        await applicationDbContext.VaultMembers.Where(m => m.UserId == userId).ExecuteDeleteAsync(cancellationToken);
        await applicationDbContext.Vaults
            .Where(v => v.OwnerUserId == userId && v.Type == VaultType.Personal)
            .ExecuteDeleteAsync(cancellationToken);

        return await userManager.Users
            .Where(u => u.Id == userId && !u.EmailConfirmed)
            .ExecuteDeleteAsync(cancellationToken) == 1;
    }
}