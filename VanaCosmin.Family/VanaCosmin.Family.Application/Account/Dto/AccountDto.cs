namespace VanaCosmin.Family.Application.Account.Dto;

public sealed record AccountDto
{
    public string Email { get; init; } = string.Empty;
    public string? Name { get; init; }
    public bool EmailConfirmed { get; init; }
    public DateTime? CreatedAt { get; init; }

    public string? PendingEmail { get; init; }
}

public sealed record UpdateAccountDto
{
    public string? Name { get; init; }
}

public sealed record EmailChangeDto
{
    public string NewEmail { get; init; } = string.Empty;
}

public sealed record ConfirmEmailChangeDto
{
    public string Email { get; init; } = string.Empty;
    public string Token { get; init; } = string.Empty;
}