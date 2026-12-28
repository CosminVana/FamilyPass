using VanaCosmin.Family.Application.Shared.Services.Interfaces;

namespace VanaCosmin.Family.Api.Services;

public class AuthKeyAccessor(IHttpContextAccessor httpContextAccessor) : IAuthKeyAccessor
{
    public const string HeaderName = "X-Auth-Key";
    public const int AuthKeyLength = 32;

    private const int MaxHeaderLength = 64;

    public byte[]? AuthKey
    {
        get
        {
            var header = httpContextAccessor.HttpContext?.Request.Headers[HeaderName].ToString();
            if (string.IsNullOrEmpty(header) || header.Length > MaxHeaderLength)
                return null;

            Span<byte> buffer = stackalloc byte[MaxHeaderLength];
            return Convert.TryFromBase64String(header, buffer, out var written) && written == AuthKeyLength
                ? buffer[..written].ToArray()
                : null;
        }
    }
}