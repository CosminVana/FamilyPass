using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using System.Text.Json;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Users.Dto;
using VanaCosmin.Family.Application.Users.Queries.GetUserKeys;
using VanaCosmin.Family.Application.Users.Queries.LookupUser;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Users;

[TestClass]
public sealed class UserKeysQueriesTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly Guid _ana;
    private readonly Guid _bob;
    private readonly Guid _invited;
    private readonly Guid _stranger;
    private readonly Guid _unconfirmed;
    private readonly Guid _expiredCaller;
    private readonly UserKeys _bobKeys;

    public UserKeysQueriesTests()
    {
        _context = _factory.CreateContext();
        _ana = _context.AddUser("ana@example.com");
        _bob = _context.AddUser("bob@example.com");
        _invited = _context.AddUser("invited@example.com");
        _stranger = _context.AddUser("stranger@example.com");
        _unconfirmed = _context.AddUser("unconfirmed@example.com", emailConfirmed: false);
        _expiredCaller = _context.AddUser("expired@example.com");
        foreach (var user in new[] { _ana, _invited, _stranger, _unconfirmed, _expiredCaller })
            _context.AddUserKeys(user);
        _bobKeys = _context.AddUserKeys(_bob);

        _context.AddVault(_ana,
            new VaultSeeding.Member(_bob, VaultPermission.View),
            new VaultSeeding.Member(_invited, VaultPermission.Edit, VaultMemberStatus.Invited),
            new VaultSeeding.Member(_expiredCaller, VaultPermission.View, ExpiresAt: _time.GetUtcNow().UtcDateTime.AddDays(-1)));
        _context.AddVault(_stranger);
        _context.ChangeTracker.Clear();
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private AuditService Audit() =>
        new(_context, Substitute.For<IRequestInfoService>(), Substitute.For<ICurrentUserService>(), _time);

    private async Task<UserPublicKeysDto?> LookupAsync(Guid caller, string email)
    {
        var query = new LookupUserQuery { Email = email };
        query.SetExecutingUser(TestCurrentUser.Create(caller));
        return await new LookupUserQueryHandler(_context, new UpperInvariantLookupNormalizer(), Audit()).Handle(query, CancellationToken.None);
    }

    private async Task<UserPublicKeysDto?> GetKeysAsync(Guid caller, Guid target)
    {
        var query = new GetUserKeysQuery { UserId = target };
        query.SetExecutingUser(TestCurrentUser.Create(caller));
        return await new GetUserKeysQueryHandler(_context, _time).Handle(query, CancellationToken.None);
    }

    [TestMethod]
    public async Task Lookup_finds_the_account_with_exactly_this_email_and_returns_its_public_keys()
    {
        var result = await LookupAsync(_stranger, "  Bob@Example.com ");

        Assert.IsNotNull(result);
        Assert.AreEqual(_bob, result.UserId);
        Assert.AreEqual("bob@example.com", result.Email);
        CollectionAssert.AreEqual(_bobKeys.PublicEncryptionKey, result.PublicEncryptionKey);
        CollectionAssert.AreEqual(_bobKeys.PublicSigningKey, result.PublicSigningKey);
        CollectionAssert.AreEqual(_bobKeys.PublicKeySignature, result.PublicKeySignature);
        Assert.AreEqual(1, result.AccountKeyVersion);
    }

    [TestMethod]
    public async Task Lookup_is_an_exact_match_not_a_search()
    {
        Assert.IsNull(await LookupAsync(_ana, "bob@example.co"));
        Assert.IsNull(await LookupAsync(_ana, "ob@example.com"));
        Assert.IsNull(await LookupAsync(_ana, "%@example.com"));
    }

    [TestMethod]
    public async Task Lookup_does_not_find_an_account_whose_email_is_not_confirmed()
    {
        Assert.IsNull(await LookupAsync(_ana, "unconfirmed@example.com"));
    }

    [TestMethod]
    public async Task Every_lookup_is_audited_found_or_not_without_the_email()
    {
        await LookupAsync(_ana, "bob@example.com");
        await LookupAsync(_ana, "nobody@example.com");

        var entries = await _context.AuditLogs.AsNoTracking().OrderBy(a => a.Timestamp).ThenBy(a => a.TargetId == null).ToListAsync();
        Assert.HasCount(2, entries);
        Assert.IsTrue(entries.All(e => e.Action == AuditAction.UserLookup && e.ActorUserId == _ana && e.TargetType == AuditTargetType.User));

        var found = entries.Single(e => e.TargetId == _bob);
        Assert.IsTrue(JsonDocument.Parse(found.Details!).RootElement.GetProperty("found").GetBoolean());
        var missing = entries.Single(e => e.TargetId == null);
        Assert.IsFalse(JsonDocument.Parse(missing.Details!).RootElement.GetProperty("found").GetBoolean());
        Assert.IsFalse(entries.Any(e => e.Details!.Contains("example.com", StringComparison.OrdinalIgnoreCase)));
    }

    [TestMethod]
    public async Task Keys_by_id_are_served_for_the_caller_and_people_in_a_shared_vault()
    {
        Assert.AreEqual(_ana, (await GetKeysAsync(_ana, _ana))?.UserId, "own keys");
        Assert.AreEqual(_bob, (await GetKeysAsync(_ana, _bob))?.UserId, "manager sees a member");
        Assert.AreEqual(_ana, (await GetKeysAsync(_bob, _ana))?.UserId, "member sees the manager");
        Assert.AreEqual(_invited, (await GetKeysAsync(_ana, _invited))?.UserId, "an invited member, for confirming them");
        Assert.AreEqual(_expiredCaller, (await GetKeysAsync(_ana, _expiredCaller))?.UserId, "a member whose access expired");
    }

    [TestMethod]
    public async Task Keys_by_id_are_404_for_unrelated_and_unknown_users()
    {
        Assert.IsNull(await GetKeysAsync(_ana, _stranger), "no shared vault");
        Assert.IsNull(await GetKeysAsync(_stranger, _bob), "no shared vault");
        Assert.IsNull(await GetKeysAsync(_ana, Guid.NewGuid()), "no such user");
        Assert.IsNull(await GetKeysAsync(_ana, _unconfirmed), "no shared vault");
    }

    [TestMethod]
    public async Task A_caller_whose_own_access_expired_no_longer_gets_the_others_keys()
    {
        Assert.IsNull(await GetKeysAsync(_expiredCaller, _ana));
        Assert.IsNull(await GetKeysAsync(_expiredCaller, _bob));
    }

    [TestMethod]
    public async Task An_invited_caller_gets_the_keys_of_the_vaults_members()
    {
        Assert.AreEqual(_ana, (await GetKeysAsync(_invited, _ana))?.UserId);
    }
}