using System.Text.Json.Serialization;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Families.Dto;

public sealed record FamilyDto
{
    public Guid Id { get; init; }
    public string Name { get; init; } = string.Empty;

    public int MemberCount { get; init; }

    [JsonConverter(typeof(JsonStringEnumConverter))]
    public FamilyRole MyRole { get; init; }

    public DateTime CreatedAt { get; init; }
    public byte[] RowVersion { get; init; } = [];
}

public sealed record CreateFamilyDto
{
    public string Name { get; init; } = string.Empty;
}

public sealed record UpdateFamilyDto
{
    public string Name { get; init; } = string.Empty;
    public byte[] RowVersion { get; init; } = [];
}

public sealed record FamilyVaultsDto
{
    public Guid[] VaultIds { get; init; } = [];
}