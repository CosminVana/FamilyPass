namespace VanaCosmin.Family.Application.Account.Dto;

public sealed record UserPreferencesDto
{
    public int AutoLockMinutes { get; init; }

    public int ClipboardClearSeconds { get; init; }
}