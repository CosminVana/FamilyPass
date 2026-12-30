using Cortex.Mediator.Queries;
using Microsoft.AspNetCore.Identity;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Users.Dto;
using VanaCosmin.Family.Application.Users.Services;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Users.Queries.GetUserDeletionPreview;

public class GetUserDeletionPreviewQueryHandler(
    IApplicationDbContext applicationDbContext,
    UserManager<ApplicationUser> userManager,
    IAuditService auditService,
    TimeProvider timeProvider)
    : IQueryHandler<GetUserDeletionPreviewQuery, UserDeletionPreviewDto?>
{
    public async Task<UserDeletionPreviewDto?> Handle(GetUserDeletionPreviewQuery request, CancellationToken cancellationToken)
    {
        var administratorId = await GlobalAdministrators.RequireAsync(userManager, request.User);
        var user = await userManager.FindByEmailAsync(request.Email.Trim());

        await auditService.LogAsync(AuditAction.UserLookup, AuditTargetType.User, user?.Id,
            new UserLookupAuditDetails(user is not null), administratorId, cancellationToken);
        await applicationDbContext.SaveChangesAsync(cancellationToken);
        if (user is null)
            return null;

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var plan = await UserDeletionPlan.LoadAsync(applicationDbContext, user.Id, now, cancellationToken);
        return new UserDeletionPreviewDto
        {
            UserId = user.Id,
            Name = user.DisplayName,
            Email = user.Email,
            DeletesPersonalVault = plan.DeletedVaults.Any(v => v.Type == VaultType.Personal),
            DeletedVaultCount = plan.DeletedVaults.Count(v => v.Type != VaultType.Personal),
            LeftVaultCount = plan.LeftVaults.Count,
            DeletedFamilies = [.. plan.DeletedFamilies.Select(f => f.Name)],
            LeftFamilies = [.. plan.LeftFamilies.Select(f => f.Name)],
            VaultsInUse =
            [
                .. plan.VaultsInUse.Select(v => new VaultInUseDto
                {
                    VaultId = v.Id,
                    VaultType = v.Type,
                    FamilyName = v.OwnerFamily?.Name,
                    People = [.. UserDeletionPlan.OtherUsers(v, user.Id, now).Select(m => PersonDto.From(m.User))],
                }),
            ],
            HandOvers =
            [
                .. plan.HandOvers.Select(h => new FamilyHandOverDto
                {
                    FamilyId = h.Owner.FamilyId,
                    Name = h.Owner.Family.Name,
                    Candidates = [.. h.Candidates.Select(c => PersonDto.From(c.User))],
                }),
            ],
        };
    }
}