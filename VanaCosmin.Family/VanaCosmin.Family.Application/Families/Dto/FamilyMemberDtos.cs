using System.Text.Json.Serialization;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Dto;

public sealed record FamilyMemberDto
{
    public Guid UserId { get; init; }
    public string? Email { get; init; }
    public string? DisplayName { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public FamilyRole Role { get; init; }

    public DateTime? JoinedAt { get; init; }

    public Guid[] VaultIds { get; init; } = [];
}

public sealed record FamilyMemberUpdateDto
{
    [JsonConverter(typeof(JsonStringEnumConverter))]
    public FamilyRole Role { get; init; }
}

public sealed record FamilyMemberRemovalDto
{
    public Guid[] VaultIds { get; init; } = [];
}

public sealed record TransferFamilyOwnershipDto
{
    public Guid NewOwnerId { get; init; }
}