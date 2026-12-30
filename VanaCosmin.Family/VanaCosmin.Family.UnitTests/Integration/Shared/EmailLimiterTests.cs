using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Maintenance;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Shared;

[TestClass]
public sealed class EmailLimiterTests : IDisposable
{
    private static readonly Guid Ana = Guid.NewGuid();
    private static readonly Guid Bob = Guid.NewGuid();

    private readonly SqliteDbContextFactory _database = new();
    private readonly TestTimeProvider _time = new();

    public void Dispose() => _database.Dispose();

    private EmailLimiter Limiter(int dailyLimit = 100) => EmailLimiterFactory.Create(_database, new EmailLimitsConfig
    {
        EmailChangesPerUserPerHour = 1,
        InvitationsPerUserPerHour = 2,
        NotificationsPerUserPerHour = 3,
        DailyLimit = dailyLimit,
    }, _time);

    private static Task<TimeSpan?> RetryAfterAsync(EmailLimiter limiter, EmailKind kind, Guid user, string command = "Command") =>
        limiter.TakeAsync(kind, command, user, CancellationToken.None);

    private static async Task<bool> TakeAsync(EmailLimiter limiter, EmailKind kind, Guid user, string command = "Command") =>
        await RetryAfterAsync(limiter, kind, user, command) is null;

    private static Task<bool> SendAsync(EmailLimiter limiter, int emails = 1)
    {
        for (var i = 0; i < emails; i++)
            limiter.AddQueued();
        return limiter.SaveQueuedAndCheckDailyLimitReachedAsync(CancellationToken.None);
    }

    [TestMethod]
    public async Task All_invitations_of_one_user_share_a_limit_that_ends_after_an_hour()
    {
        var limiter = Limiter();

        Assert.IsTrue(await TakeAsync(limiter, EmailKind.Invitation, Ana, "InviteVaultMember"));
        _time.Advance(TimeSpan.FromMinutes(20));
        Assert.IsTrue(await TakeAsync(limiter, EmailKind.Invitation, Ana, "CreateFamilyInvitation"));

        Assert.AreEqual(TimeSpan.FromMinutes(40), await RetryAfterAsync(limiter, EmailKind.Invitation, Ana, "InviteVaultMember"));
        Assert.IsTrue(await TakeAsync(limiter, EmailKind.Invitation, Bob));
        Assert.IsTrue(await TakeAsync(limiter, EmailKind.EmailChange, Ana));

        _time.Advance(TimeSpan.FromMinutes(40));
        Assert.IsTrue(await TakeAsync(limiter, EmailKind.Invitation, Ana));
    }

    [TestMethod]
    public async Task Other_actions_are_limited_one_by_one()
    {
        var limiter = Limiter();

        for (var i = 0; i < 3; i++)
            Assert.IsTrue(await TakeAsync(limiter, EmailKind.Notification, Ana, "ReportActivity"));

        Assert.IsFalse(await TakeAsync(limiter, EmailKind.Notification, Ana, "ReportActivity"));
        Assert.IsTrue(await TakeAsync(limiter, EmailKind.Notification, Ana, "RemoveVaultMember"));
    }

    [TestMethod]
    public async Task The_daily_limit_holds_back_invitations_and_email_changes_until_the_next_day()
    {
        var limiter = Limiter(dailyLimit: 2);

        Assert.IsFalse(await SendAsync(limiter));
        Assert.IsTrue(await SendAsync(limiter));
        Assert.IsFalse(await SendAsync(limiter));

        Assert.AreEqual(TimeSpan.FromHours(12), await RetryAfterAsync(limiter, EmailKind.Invitation, Ana));
        Assert.IsFalse(await TakeAsync(limiter, EmailKind.EmailChange, Ana));
        Assert.IsTrue(await TakeAsync(limiter, EmailKind.Notification, Ana));

        _time.Advance(TimeSpan.FromHours(12));
        Assert.IsTrue(await TakeAsync(limiter, EmailKind.Invitation, Ana));
        Assert.IsFalse(await SendAsync(limiter));
        Assert.IsTrue(await SendAsync(limiter));
    }

    [TestMethod]
    [DataRow(1, 1)]
    [DataRow(5, 7)]
    public async Task Reaching_the_daily_limit_is_noticed_when_several_emails_are_counted_together(int dailyLimit, int emails)
    {
        var limiter = Limiter(dailyLimit);

        Assert.IsTrue(await SendAsync(limiter, emails));
        Assert.IsFalse(await SendAsync(limiter));
    }

    [TestMethod]
    public async Task Emails_waiting_to_be_sent_count_towards_the_daily_limit()
    {
        var limiter = Limiter(dailyLimit: 2);

        limiter.AddQueued();
        limiter.AddQueued();

        Assert.IsFalse(await TakeAsync(limiter, EmailKind.Invitation, Ana));
    }

    [TestMethod]
    public async Task Counters_survive_a_restart()
    {
        var before = Limiter(dailyLimit: 3);
        Assert.IsTrue(await TakeAsync(before, EmailKind.EmailChange, Ana));
        Assert.IsFalse(await SendAsync(before, 2));

        var after = Limiter(dailyLimit: 3);

        Assert.IsFalse(await TakeAsync(after, EmailKind.EmailChange, Ana));
        Assert.IsTrue(await TakeAsync(after, EmailKind.EmailChange, Bob));
        Assert.IsTrue(await SendAsync(after));
        Assert.IsFalse(await TakeAsync(after, EmailKind.Invitation, Bob));
    }

    [TestMethod]
    public async Task Emails_that_could_not_be_counted_are_counted_with_the_next_ones()
    {
        var limiter = Limiter(dailyLimit: 2);
        limiter.AddQueued();
        using var cancelled = new CancellationTokenSource();
        await cancelled.CancelAsync();

        await Assert.ThrowsAsync<OperationCanceledException>(() => limiter.SaveQueuedAndCheckDailyLimitReachedAsync(cancelled.Token));

        Assert.IsTrue(await SendAsync(limiter));
    }

    [TestMethod]
    public async Task The_clean_up_deletes_only_ended_counters()
    {
        var limiter = Limiter();
        await TakeAsync(limiter, EmailKind.Invitation, Ana);
        await SendAsync(limiter);
        _time.Advance(TimeSpan.FromHours(1));
        await TakeAsync(limiter, EmailKind.Invitation, Bob);

        await using var context = _database.CreateContext();
        await new EmailCounterCleanupJob(context, _time).RunAsync(CancellationToken.None);

        var users = await context.EmailCounters.Select(c => c.UserId).ToListAsync();
        CollectionAssert.AreEquivalent(new[] { Bob, Guid.Empty }, users);
    }
}