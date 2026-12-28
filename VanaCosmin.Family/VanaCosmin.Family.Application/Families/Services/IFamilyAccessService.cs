using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Services;

public sealed record FamilyMembership(Guid FamilyId, Guid UserId, FamilyRole Role);

public interface IFamilyAccessService
{
    Task<FamilyMembership?> GetMembershipAsync(Guid familyId, Guid userId, CancellationToken cancellationToken);

    Task<FamilyMembership?> RequireAdminAsync(Guid familyId, Guid userId, CancellationToken cancellationToken);

    Task<FamilyMembership?> RequireOwnerAsync(Guid familyId, Guid userId, CancellationToken cancellationToken);
}