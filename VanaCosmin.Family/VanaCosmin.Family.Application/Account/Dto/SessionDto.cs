namespace VanaCosmin.Family.Application.Account.Dto;

public sealed record SessionDto
{
    public Guid Id { get; init; }

    public string? DeviceName { get; init; }

    public string? Browser { get; init; }

    public string? OperatingSystem { get; init; }

    public DateTime CreatedAt { get; init; }

    public DateTime LastUsedAt { get; init; }

    public bool IsCurrent { get; init; }

    public bool IsNewDevice { get; init; }
}

public sealed record SessionsSummaryDto
{
    public int Total { get; init; }

    public int Others { get; init; }

    public bool HasNewDevice { get; init; }
}