using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Authentication;

[TestClass]
public sealed class KnownDevicesTests : IDisposable
{
    private const string DeviceToken = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly Guid _ana;
    private readonly Guid _bob;

    public KnownDevicesTests()
    {
        _context = _factory.CreateContext();
        _ana = _context.AddUser("ana@example.com");
        _bob = _context.AddUser("bob@example.com");
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private async Task<Guid> SessionAsync(Guid userId, byte[]? deviceHash, DateTime? revokedAt = null)
    {
        var token = new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            TokenHash = RandomNumberGenerator.GetBytes(32),
            SessionId = Guid.NewGuid(),
            SecurityStamp = "stamp",
            DeviceHash = deviceHash,
            RevokedAt = revokedAt,
        };
        _context.RefreshTokens.Add(token);
        await _context.SaveChangesAsync();
        return token.SessionId;
    }

    private Task<List<Guid>> KnownSessionsAsync() =>
        _context.RefreshTokens.AsNoTracking().Where(t => t.DeviceHash != null).Select(t => t.SessionId).ToListAsync();

    [TestMethod]
    public void The_same_browser_has_an_unrelated_hash_for_each_person()
    {
        CollectionAssert.AreEqual(KnownDevices.Hash(DeviceToken, _ana), KnownDevices.Hash(DeviceToken, _ana));
        CollectionAssert.AreNotEqual(KnownDevices.Hash(DeviceToken, _ana), KnownDevices.Hash(DeviceToken, _bob));
    }

    [TestMethod]
    [DataRow(null)]
    [DataRow("")]
    [DataRow("short")]
    [DataRow("not base64 url!")]
    public void A_malformed_code_has_no_hash(string? deviceToken) =>
        Assert.IsNull(KnownDevices.Hash(deviceToken, _ana));

    [TestMethod]
    public async Task Forgetting_a_session_forgets_its_device_in_all_its_sessions()
    {
        var current = await SessionAsync(_ana, [1]);
        var phone = await SessionAsync(_ana, [2]);
        await SessionAsync(_ana, [2], revokedAt: DateTime.UnixEpoch);
        var tablet = await SessionAsync(_ana, [3]);
        var bobs = await SessionAsync(_bob, [2]);

        await KnownDevices.ForgetAsync(_context, _ana, phone, current, CancellationToken.None);

        CollectionAssert.AreEquivalent(new[] { current, tablet, bobs }, await KnownSessionsAsync());
    }

    [TestMethod]
    public async Task Forgetting_an_older_session_of_this_device_keeps_the_device_known()
    {
        var current = await SessionAsync(_ana, [1]);
        var older = await SessionAsync(_ana, [1]);

        await KnownDevices.ForgetAsync(_context, _ana, older, current, CancellationToken.None);

        CollectionAssert.AreEquivalent(new[] { current, older }, await KnownSessionsAsync());
    }

    [TestMethod]
    public async Task Forgetting_a_session_without_a_device_forgets_nothing()
    {
        var current = await SessionAsync(_ana, [1]);
        var tablet = await SessionAsync(_ana, [3]);
        var unknown = await SessionAsync(_ana, null);

        await KnownDevices.ForgetAsync(_context, _ana, unknown, current, CancellationToken.None);

        CollectionAssert.AreEquivalent(new[] { current, tablet }, await KnownSessionsAsync());
    }

    [TestMethod]
    public async Task Forgetting_the_others_keeps_this_device_and_other_people()
    {
        var current = await SessionAsync(_ana, [1]);
        await SessionAsync(_ana, [2]);
        await SessionAsync(_ana, [3], revokedAt: DateTime.UnixEpoch);
        var bobs = await SessionAsync(_bob, [2]);

        await KnownDevices.ForgetOthersAsync(_context, _ana, current, CancellationToken.None);

        CollectionAssert.AreEquivalent(new[] { current, bobs }, await KnownSessionsAsync());
    }

    [TestMethod]
    public async Task Without_a_current_session_every_device_is_forgotten()
    {
        await SessionAsync(_ana, [1]);
        await SessionAsync(_ana, [2]);

        await KnownDevices.ForgetOthersAsync(_context, _ana, currentSessionId: null, CancellationToken.None);

        Assert.IsEmpty(await KnownSessionsAsync());
    }
}
