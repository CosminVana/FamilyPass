using Microsoft.AspNetCore.WebUtilities;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Services;

public class RefreshTokenService(JwtConfig jwtConfig, IRequestInfoService requestInfoService, TimeProvider timeProvider)
{
    public const int TokenBytes = 32;
    public const int MaxDeviceNameLength = 100;

    public (IssuedRefreshToken Issued, RefreshToken Entity) Issue(ApplicationUser user, Guid sessionId, string? deviceName)
    {
        var raw = RandomNumberGenerator.GetBytes(TokenBytes);
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var expiresAt = now.AddDays(jwtConfig.RefreshTokenLifetimeDays);

        var entity = new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = SHA256.HashData(raw),
            SessionId = sessionId,
            DeviceName = Truncate(deviceName, MaxDeviceNameLength),
            UserAgent = Truncate(requestInfoService.UserAgent, 512),
            IpAddress = Truncate(requestInfoService.IpAddress, 45),
            SecurityStamp = user.SecurityStamp ?? string.Empty,
            CreatedAt = now,
            LastUsedAt = now,
            ExpiresAt = expiresAt,
        };

        return (new IssuedRefreshToken(WebEncoders.Base64UrlEncode(raw), expiresAt), entity);
    }

    public static byte[]? Hash(string? token)
    {
        if (string.IsNullOrEmpty(token) || token.Length > 64)
            return null;

        try
        {
            var raw = WebEncoders.Base64UrlDecode(token);
            return raw.Length == TokenBytes ? SHA256.HashData(raw) : null;
        }
        catch (FormatException)
        {
            return null;
        }
    }

    private static string? Truncate(string? value, int maxLength) =>
        value is null || value.Length <= maxLength ? value : value[..maxLength];
}