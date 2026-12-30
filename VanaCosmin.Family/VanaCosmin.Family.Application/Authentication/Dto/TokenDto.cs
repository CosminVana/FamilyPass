namespace VanaCosmin.Family.Application.Authentication.Dto;

public record TokenDto
{
    public string TokenType { get; init; } = "Bearer";
    public string AccessToken { get; init; } = string.Empty;

    public int ExpiresIn { get; init; }
}

public sealed record IssuedRefreshToken(string Value, DateTime ExpiresAt);

public sealed record IssuedDeviceToken(string Value, DateTime ExpiresAt);

public sealed record AuthenticationResultDto(TokenDto Token, IssuedRefreshToken RefreshToken, IssuedDeviceToken? DeviceToken = null);