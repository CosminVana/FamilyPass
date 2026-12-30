using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text;
using VanaCosmin.Family.Application.Authentication.Maintenance;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Authentication.Services;

public class RegistrationIdReservations(
    IApplicationDbContext applicationDbContext,
    IServerKeyProvider serverKeyProvider,
    TimeProvider timeProvider)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromDays(UnconfirmedAccountCleanupJob.RetentionDays + 2);

    private static readonly byte[] Purpose = Encoding.UTF8.GetBytes("familypass:registration-id:v1");

    private DateTime Now => timeProvider.GetUtcNow().UtcDateTime;

    public async Task<bool> TryReserveAsync(string normalizedEmail, IEnumerable<Guid> ids, CancellationToken cancellationToken)
    {
        var key = await HashKeyAsync(cancellationToken);
        foreach (var id in ids)
            if (!await TryReserveAsync(id, HashEmail(key, id, normalizedEmail), cancellationToken))
                return false;

        return true;
    }

    public Task<bool> IsReservedAsync(Guid id, CancellationToken cancellationToken)
    {
        var now = Now;
        return applicationDbContext.ReservedRegistrationIds.AnyAsync(r => r.Id == id && r.ExpiresAt > now, cancellationToken);
    }

    private async Task<bool> TryReserveAsync(Guid id, byte[] emailHash, CancellationToken cancellationToken)
    {
        if (await RenewAsync(id, emailHash, cancellationToken))
            return true;
        if (await IsReservedForAnotherAsync(id, emailHash, cancellationToken))
            return false;

        var reservation = new ReservedRegistrationId { Id = id, EmailHash = emailHash, ExpiresAt = Now + Lifetime };
        applicationDbContext.ReservedRegistrationIds.Add(reservation);
        try
        {
            await applicationDbContext.SaveChangesAsync(cancellationToken);
            return true;
        }
        catch (DbUpdateException)
        {
            applicationDbContext.ReservedRegistrationIds.Remove(reservation);
            if (await RenewAsync(id, emailHash, cancellationToken))
                return true;
            if (await IsReservedForAnotherAsync(id, emailHash, cancellationToken))
                return false;
            throw;
        }
    }

    private Task<bool> IsReservedForAnotherAsync(Guid id, byte[] emailHash, CancellationToken cancellationToken)
    {
        var now = Now;
        return applicationDbContext.ReservedRegistrationIds
            .AnyAsync(r => r.Id == id && r.EmailHash != emailHash && r.ExpiresAt > now, cancellationToken);
    }

    private async Task<bool> RenewAsync(Guid id, byte[] emailHash, CancellationToken cancellationToken)
    {
        var now = Now;
        var expiresAt = now + Lifetime;
        return await applicationDbContext.ReservedRegistrationIds
            .Where(r => r.Id == id && (r.EmailHash == emailHash || r.ExpiresAt <= now))
            .ExecuteUpdateAsync(set => set
                .SetProperty(r => r.EmailHash, emailHash)
                .SetProperty(r => r.ExpiresAt, expiresAt), cancellationToken) == 1;
    }

    private async Task<byte[]> HashKeyAsync(CancellationToken cancellationToken) =>
        HKDF.DeriveKey(HashAlgorithmName.SHA256, await serverKeyProvider.GetKeyAsync(cancellationToken), HMACSHA256.HashSizeInBytes, info: Purpose);

    private static byte[] HashEmail(byte[] key, Guid id, string normalizedEmail)
    {
        byte[] message = [.. id.ToByteArray(bigEndian: true), .. Encoding.UTF8.GetBytes(normalizedEmail)];
        return HMACSHA256.HashData(key, message);
    }
}