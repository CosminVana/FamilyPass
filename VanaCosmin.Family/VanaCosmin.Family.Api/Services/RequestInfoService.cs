using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Api.Services;

public class RequestInfoService(IHttpContextAccessor httpContextAccessor) : IRequestInfoService
{
    public string? IpAddress => httpContextAccessor.HttpContext?.Connection.RemoteIpAddress?.ToString();

    public string? UserAgent
    {
        get
        {
            var userAgent = httpContextAccessor.HttpContext?.Request.Headers.UserAgent.ToString();
            return string.IsNullOrEmpty(userAgent) ? null : userAgent;
        }
    }
}