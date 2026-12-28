using System.Text.Json;
using VanaCosmin.Family.Application.Activity.Dto;
using VanaCosmin.Family.Application.Activity.Queries.GetAccountActivity;
using VanaCosmin.Family.Application.Activity.Queries.GetFamilyActivity;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Shared.Audit;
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
    private readonly DateTime _start = new(2026, 6, 1, 12, 0, 0, DateTimeKind.Utc);
    private int _minutes;

    public ActivityQueriesTests()
    {
        _context = _factory.CreateContext();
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
        var row = new AuditLog
        {
            Id = Guid.NewGuid(),
            Action = action,
            ActorUserId = actor,
            TargetType = targetType,
            TargetId = targetId,
            Timestamp = _start.AddMinutes(++_minutes),
            IpAddress = "203.0.113.7",
            UserAgent = "Firefox",
            Details = details is null ? null : JsonSerializer.Serialize(details, details.GetType(), Json),
        };
        _context.AuditLogs.Add(row);
        _context.SaveChanges();
        return row;
    }

    private Task<ActivityPageDto> AccountAsync(Guid user, string? type = null, DateTime? before = null, int take = 50) =>
        new GetAccountActivityQueryHandler(_context)
            .Handle(As(new GetAccountActivityQuery { Type = type, Before = before, Take = take }, user), CancellationToken.None);

    private Task<ActivityPageDto?> FamilyAsync(Guid user, Guid familyId, string? type = null, DateTime? before = null, int take = 50) =>
        new GetFamilyActivityQueryHandler(_context, new FamilyAccessService(_context))
            .Handle(As(new GetFamilyActivityQuery { FamilyId = familyId, Type = type, Before = before, Take = take }, user), CancellationToken.None);

    [TestMethod]
    public async Task Account_activity_has_my_own_entries_only()
    {
        var session = Guid.NewGuid();
        var mine = Log(AuditAction.SignedIn, _me, AuditTargetType.Session, session, new SignInAuditDetails("Laptop"));
        var failed = Log(AuditAction.SignInFailed, null, AuditTargetType.User, _me);
        var addedMe = Log(AuditAction.VaultMemberInvited, _ana, AuditTargetType.Vault, Guid.NewGuid(), new VaultMemberAuditDetails(_me, "Edit"));
        Log(AuditAction.SignedIn, _ana, AuditTargetType.Session, Guid.NewGuid());
        Log(AuditAction.FingerprintMismatch, _ana, AuditTargetType.User, _me);
        Log(AuditAction.ItemUpdated, _me, AuditTargetType.Item, Guid.NewGuid(), new ItemAuditDetails(Guid.NewGuid(), 2));

        var page = await AccountAsync(_me);

        CollectionAssert.AreEqual(new[] { addedMe.Id, failed.Id, mine.Id }, page.Entries.Select(e => e.Id).ToArray());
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