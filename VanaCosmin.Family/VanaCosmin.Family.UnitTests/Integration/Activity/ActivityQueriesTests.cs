using NSubstitute;
using System.Text.Json;
using System.Text.RegularExpressions;
using VanaCosmin.Family.Application.Activity.Dto;
using VanaCosmin.Family.Application.Activity.Queries.GetAccountActivity;
using VanaCosmin.Family.Application.Activity.Queries.GetFamilyActivity;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Activity;

[TestClass]
public sealed class ActivityQueriesTests : IDisposable
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly Guid _me;
    private readonly Guid _ana;
    private readonly Guid _outsider;
    private readonly TestTimeProvider _time = new();
    private readonly TestTimeProvider _logTime = new(new DateTimeOffset(2026, 6, 1, 12, 0, 0, TimeSpan.Zero));
    private readonly AuditService _audit;

    public ActivityQueriesTests()
    {
        _context = _factory.CreateContext();
        var requestInfo = Substitute.For<IRequestInfoService>();
        requestInfo.IpAddress.Returns("203.0.113.7");
        requestInfo.UserAgent.Returns("Firefox");
        _audit = new AuditService(_context, requestInfo, Substitute.For<ICurrentUserService>(), _logTime);
        _me = _context.AddUser("me@example.com");
        _ana = _context.AddUser("ana@example.com");
        _outsider = _context.AddUser("outsider@example.com");
        foreach (var user in new[] { _me, _ana, _outsider })
            _context.AddUserKeys(user);
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private static T As<T>(T request, Guid user) where T : class
    {
        ((dynamic)request).SetExecutingUser(TestCurrentUser.Create(user));
        return request;
    }

    private AuditLog Log(AuditAction action, Guid? actor, AuditTargetType targetType, Guid? targetId, IAuditDetails? details = null)
    {
        Add(action, actor, targetType, targetId, details);
        _context.SaveChanges();
        return _context.AuditLogs.OrderByDescending(a => a.Timestamp).First();
    }

    private void Add(AuditAction action, Guid? actor, AuditTargetType targetType, Guid? targetId, IAuditDetails? details)
    {
        _logTime.Advance(TimeSpan.FromMinutes(1));
        _audit.LogAsync(action, targetType, targetId, details, actor).GetAwaiter().GetResult();
    }

    private Task<ActivityPageDto> AccountAsync(Guid user, string? type = null, DateTime? before = null, int take = 50) =>
        new GetAccountActivityQueryHandler(_context)
            .Handle(As(new GetAccountActivityQuery { Type = type, Before = before, Take = take }, user), CancellationToken.None);

    private Task<ActivityPageDto?> FamilyAsync(Guid user, Guid familyId, string? type = null, DateTime? before = null, int take = 50) =>
        new GetFamilyActivityQueryHandler(_context, new FamilyAccessService(_context), new VaultAccessService(_context, _time))
            .Handle(As(new GetFamilyActivityQuery { FamilyId = familyId, Type = type, Before = before, Take = take }, user), CancellationToken.None);

    [TestMethod]
    public async Task Account_activity_has_my_own_entries_only()
    {
        var session = Guid.NewGuid();
        var mine = Log(AuditAction.SignedIn, _me, AuditTargetType.Session, session, new SignInAuditDetails("Laptop"));
        var failed = Log(AuditAction.SignInFailed, _me, AuditTargetType.User, _me);
        var addedMe = Log(AuditAction.VaultMemberInvited, _ana, AuditTargetType.Vault, Guid.NewGuid(), new VaultMemberAuditDetails(_me, "Edit"));
        Log(AuditAction.SignedIn, _ana, AuditTargetType.Session, Guid.NewGuid());
        Log(AuditAction.FingerprintMismatch, _ana, AuditTargetType.User, _me);
        Log(AuditAction.ItemUpdated, _me, AuditTargetType.Item, Guid.NewGuid(), new ItemAuditDetails(Guid.NewGuid(), 2));

        var page = await AccountAsync(_me);

        CollectionAssert.AreEqual(new[] { addedMe.Id, failed.Id, mine.Id }, page.Entries.Select(e => e.Id).ToArray());
        Assert.IsNull(page.Entries[0].IpAddress);
        Assert.IsNull(page.Entries[0].UserAgent);
        Assert.AreEqual("203.0.113.7", page.Entries[1].IpAddress);
        var signIn = page.Entries[^1];
        Assert.AreEqual("SignedIn", signIn.Action);
        Assert.AreEqual("SignIns", signIn.Category);
        Assert.AreEqual("203.0.113.7", signIn.IpAddress);
        Assert.AreEqual("Laptop", signIn.Details!.Value.GetProperty("deviceName").GetString());
        Assert.AreEqual("ana@example.com", page.Entries[0].ActorName);
        Assert.AreEqual(_me, page.Entries[0].SubjectUserId);
        Assert.IsNull(page.NextBefore);
    }

    [TestMethod]
    public async Task Account_activity_filters_by_type_and_pages()
    {
        for (var i = 0; i < 3; i++)
            Log(AuditAction.SignedIn, _me, AuditTargetType.Session, Guid.NewGuid());
        var authKey = Log(AuditAction.AuthKeyFailed, _me, AuditTargetType.User, _me);

        var security = await AccountAsync(_me, "security");
        CollectionAssert.AreEqual(new[] { authKey.Id }, security.Entries.Select(e => e.Id).ToArray());

        var first = await AccountAsync(_me, take: 2);
        Assert.HasCount(2, first.Entries);
        Assert.IsNotNull(first.NextBefore);
        var second = await AccountAsync(_me, before: first.NextBefore, take: 2);
        Assert.HasCount(2, second.Entries);
        var all = first.Entries.Concat(second.Entries).Select(e => e.Id).ToList();
        Assert.HasCount(4, all.Distinct());
        Assert.IsTrue(second.Entries.All(e => e.Timestamp < first.Entries[^1].Timestamp));
    }

    [TestMethod]
    public async Task Family_activity_hides_vaults_the_caller_is_not_in()
    {
        var family = _context.AddFamily(_ana, new VaultSeeding.FamilyPerson(_me));
        var together = _context.AddFamilyVault(family.Id, _ana, new VaultSeeding.Member(_me, VaultPermission.Edit));
        var parentsOnly = _context.AddFamilyVault(family.Id, _ana);
        var shared = _context.AddVault(_ana, new VaultSeeding.Member(_me, VaultPermission.View));

        var joined = Log(AuditAction.FamilyInvitationAccepted, _me, AuditTargetType.Family, family.Id, new FamilyInvitationAuditDetails(Guid.NewGuid(), "Member"));
        var itemId = Guid.NewGuid();
        var visibleItem = Log(AuditAction.ItemUpdated, _ana, AuditTargetType.Item, itemId, new ItemAuditDetails(together.Id, 3));
        var hiddenItem = Log(AuditAction.ItemUpdated, _ana, AuditTargetType.Item, Guid.NewGuid(), new ItemAuditDetails(parentsOnly.Id, 1));
        var hiddenMember = Log(AuditAction.VaultMemberInvited, _ana, AuditTargetType.Vault, parentsOnly.Id, new VaultMemberAuditDetails(_outsider, "View"));
        Log(AuditAction.ItemUpdated, _ana, AuditTargetType.Item, Guid.NewGuid(), new ItemAuditDetails(shared.Id, 1));
        Log(AuditAction.FamilyCreated, _outsider, AuditTargetType.Family, Guid.NewGuid());

        var page = await FamilyAsync(_me, family.Id);

        CollectionAssert.AreEqual(new[] { hiddenMember.Id, hiddenItem.Id, visibleItem.Id, joined.Id }, page!.Entries.Select(e => e.Id).ToArray());
        var item = page.Entries[2];
        Assert.AreEqual(itemId, item.TargetId);
        Assert.AreEqual(together.Id, item.VaultId);
        Assert.IsFalse(item.Hidden);
        Assert.IsNull(item.IpAddress);
        foreach (var hidden in page.Entries.Take(2))
        {
            Assert.IsTrue(hidden.Hidden);
            Assert.IsNull(hidden.TargetId);
            Assert.IsNull(hidden.VaultId);
            Assert.IsNull(hidden.Details);
            Assert.IsNull(hidden.SubjectUserId);
            Assert.AreEqual("ana@example.com", hidden.ActorName);
        }
    }

    [TestMethod]
    public async Task Family_activity_hides_a_vault_as_soon_as_the_access_ends()
    {
        var family = _context.AddFamily(_ana, new VaultSeeding.FamilyPerson(_me));
        var vault = _context.AddFamilyVault(family.Id, _ana, new VaultSeeding.Member(_me, VaultPermission.View));
        Log(AuditAction.ItemUpdated, _ana, AuditTargetType.Item, Guid.NewGuid(), new ItemAuditDetails(vault.Id, 3));
        var membership = _context.VaultMembers.Single(m => m.VaultId == vault.Id && m.UserId == _me);
        membership.ExpiresAt = _time.Now.UtcDateTime.AddMinutes(1);
        _context.SaveChanges();

        Assert.IsFalse((await FamilyAsync(_me, family.Id))!.Entries.Single().Hidden);
        _time.Advance(TimeSpan.FromMinutes(1));

        var entry = (await FamilyAsync(_me, family.Id))!.Entries.Single();
        Assert.IsTrue(entry.Hidden);
        Assert.IsNull(entry.TargetId);
        Assert.IsNull(entry.VaultId);
        Assert.IsNull(entry.Details);
    }

    [TestMethod]
    public async Task A_moved_item_never_names_a_vault_the_reader_is_not_in()
    {
        var family = _context.AddFamily(_ana, new VaultSeeding.FamilyPerson(_me));
        var together = _context.AddFamilyVault(family.Id, _ana, new VaultSeeding.Member(_me, VaultPermission.Edit));
        var parentsOnly = _context.AddFamilyVault(family.Id, _ana);
        var personal = _context.AddVault(_ana);
        var toParents = Log(AuditAction.ItemMoved, _ana, AuditTargetType.Item, Guid.NewGuid(), new ItemMoveAuditDetails(together.Id, parentsOnly.Id));
        var fromParents = Log(AuditAction.ItemMoved, _ana, AuditTargetType.Item, Guid.NewGuid(), new ItemMoveAuditDetails(parentsOnly.Id, together.Id));
        var fromPersonal = Log(AuditAction.ItemMoved, _ana, AuditTargetType.Item, Guid.NewGuid(), new ItemMoveAuditDetails(personal.Id, together.Id));
        var unseen = Log(AuditAction.ItemMoved, _ana, AuditTargetType.Item, Guid.NewGuid(), new ItemMoveAuditDetails(personal.Id, parentsOnly.Id));

        var page = await FamilyAsync(_me, family.Id);

        CollectionAssert.AreEqual(new[] { unseen.Id, fromPersonal.Id, fromParents.Id, toParents.Id }, page!.Entries.Select(e => e.Id).ToArray());
        Assert.IsTrue(page.Entries[0].Hidden);
        foreach (var entry in page.Entries.Skip(1))
        {
            Assert.IsFalse(entry.Hidden);
            Assert.AreEqual(together.Id, entry.VaultId);
        }
        var sent = JsonSerializer.Serialize(page, Json);
        StringAssert.DoesNotMatch(sent, new Regex($"{parentsOnly.Id}|{personal.Id}"));
    }

    [TestMethod]
    public async Task Family_pages_are_full_and_continue_after_the_familys_own_entries()
    {
        var family = _context.AddFamily(_ana, new VaultSeeding.FamilyPerson(_me));
        var vault = _context.AddFamilyVault(family.Id, _ana, new VaultSeeding.Member(_me, VaultPermission.Edit));
        var elsewhere = _context.AddVault(_outsider);
        AuditLog Mine() => Log(AuditAction.ItemCreated, _ana, AuditTargetType.Item, Guid.NewGuid(), new ItemAuditDetails(vault.Id, 1));
        void Others(int count)
        {
            for (var i = 0; i < count; i++)
                Add(AuditAction.ItemCreated, _outsider, AuditTargetType.Item, Guid.NewGuid(), new ItemAuditDetails(elsewhere.Id, 1));
            _context.SaveChanges();
        }
        var oldest = Mine();
        Others(2100);
        var second = Mine();
        Others(10);
        var newest = Mine();
        Others(10);

        var first = await FamilyAsync(_me, family.Id, take: 2);
        CollectionAssert.AreEqual(new[] { newest.Id, second.Id }, first!.Entries.Select(e => e.Id).ToArray());
        Assert.AreEqual(second.Timestamp, first.NextBefore);

        var last = await FamilyAsync(_me, family.Id, before: first.NextBefore, take: 2);
        CollectionAssert.AreEqual(new[] { oldest.Id }, last!.Entries.Select(e => e.Id).ToArray());
        Assert.IsNull(last.NextBefore);
    }

    [TestMethod]
    public async Task Family_activity_is_for_members_filters_and_pages()
    {
        var family = _context.AddFamily(_ana, new VaultSeeding.FamilyPerson(_me));
        var vault = _context.AddFamilyVault(family.Id, _ana, new VaultSeeding.Member(_me, VaultPermission.Edit));
        for (var i = 0; i < 3; i++)
            Log(AuditAction.ItemCreated, _ana, AuditTargetType.Item, Guid.NewGuid(), new ItemAuditDetails(vault.Id, 1));
        var renamed = Log(AuditAction.FamilyRenamed, _ana, AuditTargetType.Family, family.Id);

        Assert.IsNull(await FamilyAsync(_outsider, family.Id));
        var people = await FamilyAsync(_me, family.Id, "people");
        CollectionAssert.AreEqual(new[] { renamed.Id }, people!.Entries.Select(e => e.Id).ToArray());

        var first = await FamilyAsync(_me, family.Id, take: 3);
        Assert.HasCount(3, first!.Entries);
        var second = await FamilyAsync(_me, family.Id, before: first.NextBefore, take: 3);
        Assert.HasCount(1, second!.Entries);
        Assert.IsNull(second.NextBefore);
    }
}