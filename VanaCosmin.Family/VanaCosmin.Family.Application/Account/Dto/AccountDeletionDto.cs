using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Account.Dto;

public record AccountDeletionBlockersDto
{
    public Guid? PersonalVaultId { get; init; }

    public IReadOnlyList<Guid> OwnedVaultIds { get; init; } = [];

    public IReadOnlyList<DeletionMembershipDto> Memberships { get; init; } = [];

    public IReadOnlyList<DeletionFamilyDto> OwnedFamilies { get; init; } = [];

    public bool CanDelete => PersonalVaultId is null && OwnedVaultIds.Count == 0 && Memberships.Count == 0 && OwnedFamilies.Count == 0;
}

public record DeletionMembershipDto
{
    public Guid VaultId { get; init; }
    public VaultType VaultType { get; init; }
    public VaultPermission Permission { get; init; }
    public VaultMemberStatus Status { get; init; }

    public bool LastManager { get; init; }

    public bool Expired { get; init; }
}

public record DeletionFamilyDto
{
    public Guid FamilyId { get; init; }
    public string Name { get; init; } = string.Empty;
    public int OtherMemberCount { get; init; }
    public int VaultCount { get; init; }
}