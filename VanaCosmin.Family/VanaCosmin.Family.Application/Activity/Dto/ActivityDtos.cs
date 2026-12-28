using System.Text.Json;

namespace VanaCosmin.Family.Application.Activity.Dto;

public sealed record ActivityPageDto
{
    public ActivityEntryDto[] Entries { get; init; } = [];
    public DateTime? NextBefore { get; init; }
}

public sealed record ActivityEntryDto
{
    public Guid Id { get; init; }
    public string Action { get; init; } = string.Empty;
    public string Category { get; init; } = string.Empty;
    public DateTime Timestamp { get; init; }
    public Guid? ActorUserId { get; init; }
    public string? ActorName { get; init; }
    public string TargetType { get; init; } = string.Empty;
    public Guid? TargetId { get; init; }

    public Guid? VaultId { get; init; }

    public Guid? SubjectUserId { get; init; }
    public string? SubjectName { get; init; }

    public JsonElement? Details { get; init; }

    public string? IpAddress { get; init; }
    public string? UserAgent { get; init; }

    public bool Hidden { get; init; }
}