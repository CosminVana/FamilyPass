using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Controllers.Base;

public static class AuthCookieOptions
{
    public static CookieOptions Create(JwtConfig jwtConfig, DateTime? expiresAt = null) => new()
    {
        HttpOnly = true,
        Secure = true,
        SameSite = SameSiteMode.Strict,
        Path = jwtConfig.RefreshCookiePath,
        Expires = expiresAt is { } value ? new DateTimeOffset(DateTime.SpecifyKind(value, DateTimeKind.Utc)) : null,
        IsEssential = true,
    };
}
