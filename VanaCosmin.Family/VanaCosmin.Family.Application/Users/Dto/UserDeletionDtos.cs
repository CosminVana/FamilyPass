using System.Text.Json.Serialization;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Users.Dto;

public sealed record PersonDto(Guid UserId, string? Name, string? Email)
{
    public static PersonDto From(ApplicationUser user) => new(user.Id, user.DisplayName, user.Email);
}

public sealed record UserDeletionPreviewDto
{
    public Guid UserId { get; init; }
    public string? Name { get; init; }
    public string? Email { get; init; }

    public bool DeletesPersonalVault { get; init; }
    public int DeletedVaultCount { get; init; }
    public int LeftVaultCount { get; init; }
    public IReadOnlyList<string> DeletedFamilies { get; init; } = [];
    public IReadOnlyList<string> LeftFamilies { get; init; } = [];

    public IReadOnlyList<VaultInUseDto> VaultsInUse { get; init; } = [];
    public IReadOnlyList<FamilyHandOverDto> HandOvers { get; init; } = [];
}

public sealed record VaultInUseDto
{
    public Guid VaultId { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public VaultType VaultType { get; init; }

    public string? FamilyName { get; init; }
    public IReadOnlyList<PersonDto> People { get; init; } = [];
}

public sealed record FamilyHandOverDto
{
    public Guid FamilyId { get; init; }
    public string Name { get; init; } = string.Empty;
    public IReadOnlyList<PersonDto> Candidates { get; init; } = [];
}

public sealed record UserDeletionDto
{
    public IReadOnlyList<NewFamilyOwnerDto> NewFamilyOwners { get; init; } = [];
}

public sealed record NewFamilyOwnerDto(Guid FamilyId, Guid NewOwnerId);