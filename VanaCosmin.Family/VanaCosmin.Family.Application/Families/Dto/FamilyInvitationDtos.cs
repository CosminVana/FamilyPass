using System.Text.Json.Serialization;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Dto;

public sealed record PlannedVaultDto
{
    public Guid VaultId { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public VaultPermission Permission { get; init; }
}

public sealed record CreateFamilyInvitationDto
{
    public string Email { get; init; } = string.Empty;

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public FamilyRole Role { get; init; }

    public PlannedVaultDto[] PlannedVaults { get; init; } = [];
}

public sealed record FamilyInvitationDto
{
    public Guid Id { get; init; }
    public Guid FamilyId { get; init; }
    public string Email { get; init; } = string.Empty;

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public FamilyRole Role { get; init; }

    public Guid InvitedByUserId { get; init; }
    public DateTime CreatedAt { get; init; }
    public DateTime ExpiresAt { get; init; }
    public bool Expired { get; init; }
    public PlannedVaultDto[] PlannedVaults { get; init; } = [];
}

public enum FamilyInvitationState
{
    Pending,
    Accepted,
    Declined,
    Revoked,
    Expired,
}

public sealed record ReceivedFamilyInvitationDto
{
    public Guid Id { get; init; }
    public Guid FamilyId { get; init; }
    public string FamilyName { get; init; } = string.Empty;
    public int FamilyMemberCount { get; init; }
    public string? InvitedByName { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public FamilyRole Role { get; init; }

    public int PlannedVaultCount { get; init; }
    public DateTime ExpiresAt { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public FamilyInvitationState State { get; init; }

    public bool EmailMatches { get; init; }

    public bool EmailConfirmed { get; init; }
}

public sealed record SentFamilyInvitationDto
{
    public Guid Id { get; init; }
    public Guid FamilyId { get; init; }
    public Guid AcceptedUserId { get; init; }
    public DateTime AcceptedAt { get; init; }
    public PlannedVaultDto[] PlannedVaults { get; init; } = [];
}