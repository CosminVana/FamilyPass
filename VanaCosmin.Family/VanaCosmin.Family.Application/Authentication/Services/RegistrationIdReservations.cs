using Microsoft.Extensions.Caching.Memory;
using VanaCosmin.Family.Application.Authentication.Maintenance;

namespace VanaCosmin.Family.Application.Authentication.Services;

public sealed class RegistrationIdReservations(IMemoryCache cache)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromDays(UnconfirmedAccountCleanupJob.RetentionDays + 2);

    private readonly Lock _lock = new();

    private static string Key(Guid id) => $"registration-id:{id}";

    public bool TryReserve(string normalizedEmail, params ReadOnlySpan<Guid> ids)
    {
        lock (_lock)
        {
            foreach (var id in ids)
                if (cache.TryGetValue(Key(id), out string? owner) && owner != normalizedEmail)
                    return false;

            foreach (var id in ids)
                cache.Set(Key(id), normalizedEmail, Lifetime);
            return true;
        }
    }

    public bool IsReserved(Guid id) => cache.TryGetValue(Key(id), out _);
}