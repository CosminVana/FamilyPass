using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Controllers.Base;

public static class RefreshCookie
{
    public const string Name = "fv_refresh";

    public static void Set(HttpResponse response, JwtConfig jwtConfig, IssuedRefreshToken refreshToken) =>
        response.Cookies.Append(Name, refreshToken.Value,
            Options(jwtConfig, new DateTimeOffset(DateTime.SpecifyKind(refreshToken.ExpiresAt, DateTimeKind.Utc))));

    public static void Delete(HttpResponse response, JwtConfig jwtConfig) => response.Cookies.Delete(Name, Options(jwtConfig));

    private static CookieOptions Options(JwtConfig jwtConfig, DateTimeOffset? expires = null) => new()
    {
        HttpOnly = true,
        Secure = true,
        SameSite = SameSiteMode.Strict,
        Path = jwtConfig.RefreshCookiePath,
        Expires = expires,
        IsEssential = true,
    };
}