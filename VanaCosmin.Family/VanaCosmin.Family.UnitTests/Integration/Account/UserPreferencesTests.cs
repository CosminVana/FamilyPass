using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Commands.UpdatePreferences;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Queries.GetPreferences;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Account;

[TestClass]
public sealed class UserPreferencesTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly Guid _ana = Guid.NewGuid();
    private readonly Guid _bob = Guid.NewGuid();

    public UserPreferencesTests()
    {
        _context = _factory.CreateContext();
        foreach (var (id, email) in new[] { (_ana, "ana@example.com"), (_bob, "bob@example.com") })
            _context.Users.Add(new ApplicationUser { Id = id, UserName = email, NormalizedUserName = email.ToUpperInvariant() });
        _context.SaveChanges();
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private async Task<UserPreferencesDto?> GetAsync(Guid? user)
    {
        var query = new GetPreferencesQuery();
        if (user is not null)
            query.SetExecutingUser(TestCurrentUser.Create(user));
        return await new GetPreferencesQueryHandler(_context).Handle(query, CancellationToken.None);
    }

    private async Task<UserPreferencesDto> UpdateAsync(Guid user, int autoLockMinutes, int clipboardClearSeconds)
    {
        var command = new UpdatePreferencesCommand
        {
            Preferences = new UserPreferencesDto { AutoLockMinutes = autoLockMinutes, ClipboardClearSeconds = clipboardClearSeconds },
        };
        command.SetExecutingUser(TestCurrentUser.Create(user));
        var response = await new UpdatePreferencesCommandHandler(_context, _time).Handle(command, CancellationToken.None);
        Assert.IsTrue(response.IsValid);
        return response.Result!;
    }

    [TestMethod]
    public async Task Until_something_is_saved_the_defaults_apply_and_no_row_exists()
    {
        var preferences = await GetAsync(_ana);

        Assert.AreEqual(15, preferences!.AutoLockMinutes);
        Assert.AreEqual(30, preferences.ClipboardClearSeconds);
        Assert.AreEqual(0, await _context.UserPreferences.CountAsync());
    }

    [TestMethod]
    public async Task Saving_creates_the_row_and_the_new_values_are_read_back()
    {
        var saved = await UpdateAsync(_ana, 5, 60);

        Assert.AreEqual(5, saved.AutoLockMinutes);
        Assert.AreEqual(60, saved.ClipboardClearSeconds);
        var stored = await _context.UserPreferences.AsNoTracking().SingleAsync();
        Assert.AreEqual(_ana, stored.UserId);
        Assert.AreEqual(_time.GetUtcNow().UtcDateTime, stored.UpdatedAt);
        var read = await GetAsync(_ana);
        Assert.AreEqual(5, read!.AutoLockMinutes);
        Assert.AreEqual(60, read.ClipboardClearSeconds);
    }

    [TestMethod]
    public async Task Saving_again_updates_the_same_row()
    {
        await UpdateAsync(_ana, 5, 60);
        _time.Advance(TimeSpan.FromHours(1));

        await UpdateAsync(_ana, 120, 10);

        var stored = await _context.UserPreferences.AsNoTracking().SingleAsync();
        Assert.AreEqual(120, stored.AutoLockMinutes);
        Assert.AreEqual(10, stored.ClipboardClearSeconds);
        Assert.AreEqual(_time.GetUtcNow().UtcDateTime, stored.UpdatedAt);
    }

    [TestMethod]
    public async Task Preferences_belong_to_one_user()
    {
        await UpdateAsync(_ana, 5, 60);

        var bob = await GetAsync(_bob);
        await UpdateAsync(_bob, 30, 15);

        Assert.AreEqual(15, bob!.AutoLockMinutes);
        Assert.AreEqual(5, (await GetAsync(_ana))!.AutoLockMinutes);
        Assert.AreEqual(2, await _context.UserPreferences.CountAsync());
    }

    [TestMethod]
    public async Task Without_a_signed_in_user_nothing_is_returned_or_saved()
    {
        Assert.IsNull(await GetAsync(null));

        var command = new UpdatePreferencesCommand { Preferences = new UserPreferencesDto { AutoLockMinutes = 5, ClipboardClearSeconds = 30 } };
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() =>
            new UpdatePreferencesCommandHandler(_context, _time).Handle(command, CancellationToken.None));
    }

    [TestMethod]
    [DataRow(0, 30)]
    [DataRow(241, 30)]
    [DataRow(15, 4)]
    [DataRow(15, 301)]
    public async Task The_database_refuses_values_outside_the_ranges(int autoLockMinutes, int clipboardClearSeconds)
    {
        _context.UserPreferences.Add(new UserPreferences { UserId = _ana, AutoLockMinutes = autoLockMinutes, ClipboardClearSeconds = clipboardClearSeconds });

        await Assert.ThrowsAsync<DbUpdateException>(() => _context.SaveChangesAsync());
    }

    [TestMethod]
    public async Task Deleting_the_user_deletes_their_preferences()
    {
        await UpdateAsync(_ana, 5, 60);

        _context.Users.Remove(await _context.Users.SingleAsync(u => u.Id == _ana));
        await _context.SaveChangesAsync();

        Assert.AreEqual(0, await _context.UserPreferences.CountAsync());
    }
}