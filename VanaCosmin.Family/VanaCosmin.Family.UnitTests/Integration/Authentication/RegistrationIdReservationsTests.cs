using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using System.Data.Common;
using System.Text;
using VanaCosmin.Family.Application.Authentication.Maintenance;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Authentication;

[TestClass]
public sealed class RegistrationIdReservationsTests : IDisposable
{
    private const string Ana = "ANA@EXAMPLE.COM";
    private const string Eve = "EVE@EXAMPLE.COM";

    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _vaultId = Guid.NewGuid();
    private readonly SqliteDbContextFactory _database = new();
    private readonly TestTimeProvider _time = new();

    public void Dispose() => _database.Dispose();

    private RegistrationIdReservations Reservations(ApplicationDbContext context) => new(context, TestServerKey.Provider, _time);

    private async Task<bool> ReserveAsync(string email, params Guid[] ids)
    {
        await using var context = _database.CreateContext();
        return await Reservations(context).TryReserveAsync(email, ids, CancellationToken.None);
    }

    private async Task<bool> IsReservedAsync(Guid id)
    {
        await using var context = _database.CreateContext();
        return await Reservations(context).IsReservedAsync(id, CancellationToken.None);
    }

    [TestMethod]
    public async Task Ids_stay_reserved_for_the_email_that_used_them_first()
    {
        Assert.IsTrue(await ReserveAsync(Ana, _userId, _vaultId));

        Assert.IsFalse(await ReserveAsync(Eve, _userId, Guid.NewGuid()));
        Assert.IsFalse(await ReserveAsync(Eve, Guid.NewGuid(), _vaultId));
        Assert.IsTrue(await ReserveAsync(Ana, _userId, _vaultId));
        Assert.IsTrue(await IsReservedAsync(_vaultId));
        Assert.IsFalse(await IsReservedAsync(Guid.NewGuid()));
    }

    [TestMethod]
    public async Task A_reservation_ends_after_its_lifetime_and_every_attempt_renews_it()
    {
        await ReserveAsync(Ana, _userId);
        _time.Advance(RegistrationIdReservations.Lifetime / 2);
        await ReserveAsync(Ana, _userId);
        _time.Advance(RegistrationIdReservations.Lifetime - TimeSpan.FromSeconds(1));

        Assert.IsFalse(await ReserveAsync(Eve, _userId));

        _time.Advance(TimeSpan.FromSeconds(1));
        Assert.IsFalse(await IsReservedAsync(_userId));
        Assert.IsTrue(await ReserveAsync(Eve, _userId));
        Assert.IsFalse(await ReserveAsync(Ana, _userId));
    }

    [TestMethod]
    [DataRow(Ana, true)]
    [DataRow(Eve, false)]
    public async Task Of_two_registrations_at_the_same_moment_the_first_one_keeps_the_id(string second, bool accepted)
    {
        await using var racing = new RacingContext(_database.Options, () => ReserveAsync(Ana, _userId).GetAwaiter().GetResult());

        Assert.AreEqual(accepted, await Reservations(racing).TryReserveAsync(second, [_userId], CancellationToken.None));

        Assert.IsEmpty(racing.ChangeTracker.Entries());
        Assert.IsTrue(await ReserveAsync(Ana, _userId));
    }

    [TestMethod]
    [DataRow(Ana, true)]
    [DataRow(Eve, false)]
    public async Task An_id_reserved_right_after_looking_for_it_counts_for_its_email(string second, bool accepted)
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>(_database.Options)
            .AddInterceptors(new AfterFirstUpdate(() => ReserveAsync(Ana, _userId).GetAwaiter().GetResult()))
            .Options;
        await using var context = new ApplicationDbContext(options);

        Assert.AreEqual(accepted, await Reservations(context).TryReserveAsync(second, [_userId], CancellationToken.None));
    }

    [TestMethod]
    public async Task The_table_shows_neither_the_email_nor_which_ids_belong_together()
    {
        await ReserveAsync(Ana, _userId, _vaultId);

        await using var context = _database.CreateContext();
        var hashes = await context.ReservedRegistrationIds.Select(r => r.EmailHash).ToListAsync();

        Assert.HasCount(2, hashes);
        Assert.IsTrue(hashes.All(h => h.Length == 32 && h.AsSpan().IndexOf(Encoding.UTF8.GetBytes("ANA")) < 0));
        CollectionAssert.AreNotEqual(hashes[0], hashes[1]);
    }

    [TestMethod]
    public async Task The_clean_up_deletes_only_ended_reservations()
    {
        await ReserveAsync(Ana, _userId);
        _time.Advance(RegistrationIdReservations.Lifetime);
        await ReserveAsync(Ana, _vaultId);

        await using var context = _database.CreateContext();
        await new ReservedRegistrationIdCleanupJob(context, _time).RunAsync(CancellationToken.None);

        Assert.AreEqual(_vaultId, (await context.ReservedRegistrationIds.SingleAsync()).Id);
    }

    private sealed class AfterFirstUpdate(Action action) : DbCommandInterceptor
    {
        private bool _done;

        public override ValueTask<int> NonQueryExecutedAsync(DbCommand command, CommandExecutedEventData eventData, int result,
            CancellationToken cancellationToken = default)
        {
            if (!_done)
            {
                _done = true;
                action();
            }
            return ValueTask.FromResult(result);
        }
    }
}