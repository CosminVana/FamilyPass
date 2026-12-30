using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Shared.Email;

public sealed class EmailLimiter(IServiceScopeFactory scopeFactory, EmailLimitsConfig config, TimeProvider timeProvider)
{
    private const string DailyTotal = "DailyTotal";
    private static readonly TimeSpan Window = TimeSpan.FromHours(1);

    private int _queued;

    public async Task<TimeSpan?> TakeAsync(EmailKind kind, string command, Guid userId, CancellationToken cancellationToken)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
        var now = timeProvider.GetUtcNow().UtcDateTime;

        if (kind != EmailKind.Notification && await IsDailyLimitReachedAsync(context, now, cancellationToken))
            return EndOfDay(now) - now;

        var name = kind == EmailKind.Notification ? command : kind.ToString();
        var limit = LimitOf(kind);
        await StartWindowIfNeededAsync(context, name, userId, now, now + Window, cancellationToken);

        var counter = Counter(context, name, userId);
        if (await AddAsync(counter.Where(c => c.Count < limit), 1, cancellationToken))
            return null;

        var endsAt = await counter.Select(c => c.EndsAt).SingleAsync(cancellationToken);
        return endsAt - now;
    }

    public void AddQueued() => Interlocked.Increment(ref _queued);

    public async Task<bool> SaveQueuedAndCheckDailyLimitReachedAsync(CancellationToken cancellationToken)
    {
        var queued = Interlocked.Exchange(ref _queued, 0);
        if (queued == 0)
            return false;

        try
        {
            return await AddToDailyTotalAsync(queued, cancellationToken);
        }
        catch
        {
            Interlocked.Add(ref _queued, queued);
            throw;
        }
    }

    private async Task<bool> AddToDailyTotalAsync(int emails, CancellationToken cancellationToken)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
        var now = timeProvider.GetUtcNow().UtcDateTime;
        await StartWindowIfNeededAsync(context, DailyTotal, Guid.Empty, now, EndOfDay(now), cancellationToken);

        var total = Counter(context, DailyTotal, Guid.Empty);
        var limit = config.DailyLimit;
        if (await AddAsync(total.Where(c => c.Count < limit - emails), emails, cancellationToken))
            return false;
        if (await AddAsync(total.Where(c => c.Count >= limit - emails && c.Count < limit), emails, cancellationToken))
            return true;

        await AddAsync(total, emails, cancellationToken);
        return false;
    }

    private async Task<bool> IsDailyLimitReachedAsync(IApplicationDbContext context, DateTime now, CancellationToken cancellationToken)
    {
        var sent = await Counter(context, DailyTotal, Guid.Empty)
            .Where(c => c.EndsAt > now)
            .Select(c => c.Count)
            .SingleOrDefaultAsync(cancellationToken);
        return sent + Volatile.Read(ref _queued) >= config.DailyLimit;
    }

    private static async Task StartWindowIfNeededAsync(IApplicationDbContext context, string name, Guid userId, DateTime now,
        DateTime endsAt, CancellationToken cancellationToken)
    {
        var counter = Counter(context, name, userId);
        await counter.Where(c => c.EndsAt <= now)
            .ExecuteUpdateAsync(set => set.SetProperty(c => c.EndsAt, endsAt).SetProperty(c => c.Count, 0), cancellationToken);
        if (await counter.AnyAsync(cancellationToken))
            return;

        context.EmailCounters.Add(new EmailCounter { Name = name, UserId = userId, EndsAt = endsAt });
        try
        {
            await context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            if (!await counter.AnyAsync(cancellationToken))
                throw;
        }
    }

    private static IQueryable<EmailCounter> Counter(IApplicationDbContext context, string name, Guid userId) =>
        context.EmailCounters.AsNoTracking().Where(c => c.Name == name && c.UserId == userId);

    private static async Task<bool> AddAsync(IQueryable<EmailCounter> counter, int amount, CancellationToken cancellationToken) =>
        await counter.ExecuteUpdateAsync(set => set.SetProperty(c => c.Count, c => c.Count + amount), cancellationToken) == 1;

    private static DateTime EndOfDay(DateTime now) => now.Date.AddDays(1);

    private int LimitOf(EmailKind kind) => kind switch
    {
        EmailKind.EmailChange => config.EmailChangesPerUserPerHour,
        EmailKind.Invitation => config.InvitationsPerUserPerHour,
        _ => config.NotificationsPerUserPerHour,
    };
}