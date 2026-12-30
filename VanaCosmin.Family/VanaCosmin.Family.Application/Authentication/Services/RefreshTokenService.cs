using Microsoft.AspNetCore.WebUtilities;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Authentication.Maintenance;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Services;

public class RefreshTokenService(JwtConfig jwtConfig, IRequestInfoService requestInfoService, TimeProvider timeProvider)
{
    public const int TokenBytes = 32;
    public const int MaxDeviceNameLength = 100;

    private DateTime Now => timeProvider.GetUtcNow().UtcDateTime;

    public (IssuedRefreshToken Issued, RefreshToken Entity) Start(ApplicationUser user, string? deviceName, byte[]? deviceHash = null) =>
        Issue(user, Guid.NewGuid(), Now, deviceName, deviceHash);

    public (IssuedRefreshToken Issued, RefreshToken Entity) Continue(ApplicationUser user, RefreshToken previous) =>
        Issue(user, previous.SessionId, previous.SessionStartedAt, previous.DeviceName, previous.DeviceHash);

    public bool HasReachedMaximumAge(RefreshToken token) => EndOfSession(token.SessionStartedAt) <= Now;

    public IssuedDeviceToken IssueDeviceToken(string? current) => new(
        Decode(current) is null ? WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(TokenBytes)) : current!,
        Now.AddDays(jwtConfig.MaximumSessionDays + RefreshTokenCleanupJob.RetentionDays));

    private DateTime EndOfSession(DateTime startedAt) => startedAt.AddDays(jwtConfig.MaximumSessionDays);

    private (IssuedRefreshToken Issued, RefreshToken Entity) Issue(
        ApplicationUser user, Guid sessionId, DateTime sessionStartedAt, string? deviceName, byte[]? deviceHash)
    {
        var raw = RandomNumberGenerator.GetBytes(TokenBytes);
        var now = Now;
        var expiresAt = Earlier(now.AddDays(jwtConfig.RefreshTokenLifetimeDays), EndOfSession(sessionStartedAt));

        var entity = new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = SHA256.HashData(raw),
            SessionId = sessionId,
            DeviceName = Truncate(deviceName, MaxDeviceNameLength),
            UserAgent = Truncate(requestInfoService.UserAgent, 512),
            IpAddress = Truncate(requestInfoService.IpAddress, 45),
            DeviceHash = deviceHash,
            SecurityStamp = user.SecurityStamp ?? string.Empty,
            SessionStartedAt = sessionStartedAt,
            CreatedAt = now,
            LastUsedAt = now,
            ExpiresAt = expiresAt,
        };

        return (new IssuedRefreshToken(WebEncoders.Base64UrlEncode(raw), expiresAt), entity);
    }

    public static byte[]? Hash(string? token) => Decode(token) is { } raw ? SHA256.HashData(raw) : null;

    public static byte[]? Decode(string? token)
    {
        if (string.IsNullOrEmpty(token) || token.Length > 64)
            return null;

        try
        {
            var raw = WebEncoders.Base64UrlDecode(token);
            return raw.Length == TokenBytes ? raw : null;
        }
        catch (FormatException)
        {
            return null;
        }
    }

    private static DateTime Earlier(DateTime first, DateTime second) => first < second ? first : second;

    private static string? Truncate(string? value, int maxLength) =>
        value is null || value.Length <= maxLength ? value : value[..maxLength];
}