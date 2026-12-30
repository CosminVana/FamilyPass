using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Controllers.Base;

public static class RefreshCookie
{
    public const string Name = "fv_refresh";

    public static void Set(HttpResponse response, JwtConfig jwtConfig, IssuedRefreshToken refreshToken) =>
        response.Cookies.Append(Name, refreshToken.Value, AuthCookieOptions.Create(jwtConfig, refreshToken.ExpiresAt));

    public static void Delete(HttpResponse response, JwtConfig jwtConfig) =>
        response.Cookies.Delete(Name, AuthCookieOptions.Create(jwtConfig));
}