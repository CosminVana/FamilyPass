using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Services;

public static class KnownDevices
{
    public static byte[]? Hash(string? deviceToken, Guid userId) =>
        RefreshTokenService.Decode(deviceToken) is { } raw ? SHA256.HashData([.. raw, .. userId.ToByteArray()]) : null;

    public static Task ForgetAsync(
        IApplicationDbContext applicationDbContext, Guid userId, Guid sessionId, Guid? currentSessionId, CancellationToken cancellationToken) =>
        ForgetAsync(
            OtherDevices(applicationDbContext, userId, currentSessionId)
                .Where(t => applicationDbContext.RefreshTokens.Any(
                    ended => ended.UserId == userId && ended.SessionId == sessionId && ended.DeviceHash == t.DeviceHash)),
            cancellationToken);

    public static Task ForgetOthersAsync(
        IApplicationDbContext applicationDbContext, Guid userId, Guid? currentSessionId, CancellationToken cancellationToken) =>
        ForgetAsync(OtherDevices(applicationDbContext, userId, currentSessionId), cancellationToken);

    private static IQueryable<RefreshToken> OtherDevices(IApplicationDbContext applicationDbContext, Guid userId, Guid? currentSessionId) =>
        applicationDbContext.RefreshTokens.Where(t => t.UserId == userId
            && t.DeviceHash != null
            && !applicationDbContext.RefreshTokens.Any(
                current => current.UserId == userId && current.SessionId == currentSessionId && current.DeviceHash == t.DeviceHash));

    private static Task ForgetAsync(IQueryable<RefreshToken> tokens, CancellationToken cancellationToken) =>
        tokens.ExecuteUpdateAsync(s => s.SetProperty(t => t.DeviceHash, (byte[]?)null), cancellationToken);
}
