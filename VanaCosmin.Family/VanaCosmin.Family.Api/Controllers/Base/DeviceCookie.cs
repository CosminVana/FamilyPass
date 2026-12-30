using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Common.Configuration;

namespace VanaCosmin.Family.Api.Controllers.Base;

public static class DeviceCookie
{
    public const string Name = "fv_device";

    public static void Set(HttpResponse response, JwtConfig jwtConfig, IssuedDeviceToken deviceToken) =>
        response.Cookies.Append(Name, deviceToken.Value, AuthCookieOptions.Create(jwtConfig, deviceToken.ExpiresAt));
}
