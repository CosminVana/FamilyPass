using Microsoft.Extensions.Caching.Memory;

namespace VanaCosmin.Family.Application.Authentication.Services;

public sealed class UnknownAccountLockout(IMemoryCache cache, TimeProvider timeProvider)
{
    private sealed class Entry
    {
        public int Failures;
        public DateTimeOffset? LockedUntil;
    }

    private static string Key(string email) => $"unknown-account-lockout:{email.Trim().ToUpperInvariant()}";

    public bool IsLockedOut(string email) =>
        cache.TryGetValue(Key(email), out Entry? entry) && entry!.LockedUntil > timeProvider.GetUtcNow();

    public bool RecordFailure(string email)
    {
        var now = timeProvider.GetUtcNow();
        var entry = cache.GetOrCreate(Key(email), e =>
        {
            e.AbsoluteExpirationRelativeToNow = IdentityPolicy.LockoutDuration;
            return new Entry();
        })!;

        lock (entry)
        {
            if (entry.LockedUntil > now)
                return true;

            entry.Failures++;
            if (entry.Failures < IdentityPolicy.MaxFailedAccessAttempts)
                return false;

            entry.Failures = 0;
            entry.LockedUntil = now + IdentityPolicy.LockoutDuration;
        }

        cache.Set(Key(email), entry, IdentityPolicy.LockoutDuration);
        return true;
    }
}