using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using NSubstitute;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Account;
using VanaCosmin.Family.Application.Account.Commands.DeleteAccount;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Queries.GetAccountDeletionBlockers;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Account;

[TestClass]
public sealed class AccountDeletionTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly MemoryCache _cache = new(new MemoryCacheOptions());
    private readonly Guid _ana;
    private readonly Guid _bob;
    private readonly Guid _cleo;

    public AccountDeletionTests()
    {
        _context = _factory.CreateContext();
        _ana = _context.AddUser("ana@example.com");
        _bob = _context.AddUser("bob@example.com");
        _cleo = _context.AddUser("cleo@example.com");
        _context.AddUserKeys(_ana);
        _context.AddUserKeys(_bob);
    }

    public void Dispose()
    {
        _cache.Dispose();
        _context.Dispose();
        _factory.Dispose();
    }

    [TestMethod]
    public void Deletion_needs_step_up_but_no_auth_key()
    {
        Assert.IsTrue(typeof(DeleteAccountCommand).IsDefined(typeof(RequiresStepUpAttribute), inherit: true));
        Assert.IsTrue(typeof(DeleteAccountCommand).IsDefined(typeof(AuthKeyExemptAttribute), inherit: true));
    }

    [TestMethod]
    public async Task Blockers_list_every_vault_membership_and_owned_family()
    {
        var personal = _context.AddVault(_ana);
        personal.Type = VaultType.Personal;
        var shared = _context.AddVault(_ana, new VaultSeeding.Member(_bob, VaultPermission.View));
        var lastManager = _context.AddVault(_bob, new VaultSeeding.Member(_ana, VaultPermission.Manage));
        _context.VaultMembers.Single(m => m.VaultId == lastManager.Id && m.UserId == _bob).Permission = VaultPermission.Edit;
        var viewer = _context.AddVault(_bob, new VaultSeeding.Member(_ana, VaultPermission.View));
        var invited = _context.AddVault(_bob, new VaultSeeding.Member(_ana, VaultPermission.Edit, VaultMemberStatus.Invited));
        var expired = _context.AddVault(_bob, new VaultSeeding.Member(_ana, VaultPermission.View, ExpiresAt: _time.GetUtcNow().UtcDateTime.AddMinutes(-1)));
        var family = _context.AddFamily(_ana, new VaultSeeding.FamilyPerson(_bob));
        _context.AddFamilyVault(family.Id, _bob);
        _context.SaveChanges();

        var blockers = await BlockersAsync();

        Assert.AreEqual(personal.Id, blockers.PersonalVaultId);
        CollectionAssert.AreEqual(new[] { shared.Id }, blockers.OwnedVaultIds.ToArray());
        var memberships = blockers.Memberships.ToDictionary(m => m.VaultId);
        Assert.HasCount(4, memberships);
        Assert.IsTrue(memberships[lastManager.Id].LastManager);
        Assert.IsFalse(memberships[viewer.Id].LastManager);
        Assert.AreEqual(VaultMemberStatus.Invited, memberships[invited.Id].Status);
        Assert.IsTrue(memberships[expired.Id].Expired);
        var owned = blockers.OwnedFamilies.Single();
        Assert.AreEqual(family.Id, owned.FamilyId);
        Assert.AreEqual(1, owned.OtherMemberCount);
        Assert.AreEqual(1, owned.VaultCount);
        Assert.IsFalse(blockers.CanDelete);
    }

    [TestMethod]
    public async Task A_family_member_who_is_not_the_owner_does_not_block()
    {
        _context.AddFamily(_bob, new VaultSeeding.FamilyPerson(_ana, FamilyRole.Admin));

        var blockers = await BlockersAsync();

        Assert.IsTrue(blockers.CanDelete);
    }

    [TestMethod]
    public async Task Deletion_is_refused_with_the_blockers_while_a_membership_is_left()
    {
        var vault = _context.AddVault(_bob, new VaultSeeding.Member(_ana, VaultPermission.View));

        var response = await DeleteAsync();

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors!.ContainsKey(AccountErrors.ConflictKey));
        Assert.AreEqual(vault.Id, response.Result!.Memberships.Single().VaultId);
        Assert.IsTrue(await ReadAsync(c => c.Users.AnyAsync(u => u.Id == _ana)));
        Assert.IsTrue(await ReadAsync(c => c.UserKeys.AnyAsync(k => k.UserId == _ana)));
        _email.DidNotReceiveWithAnyArgs().Enqueue(default!);
    }

    [TestMethod]
    public async Task Deletion_is_refused_while_the_user_owns_a_family()
    {
        _context.AddFamily(_ana);

        var response = await DeleteAsync();

        Assert.IsTrue(response!.Errors!.ContainsKey(AccountErrors.ConflictKey));
        Assert.HasCount(1, response.Result!.OwnedFamilies);
    }

    [TestMethod]
    public async Task Deletion_removes_everything_personal_in_one_go()
    {
        var family = _context.AddFamily(_bob, new VaultSeeding.FamilyPerson(_ana, FamilyRole.Admin));
        var invitedFamily = _context.AddFamily(_cleo, new VaultSeeding.FamilyPerson(_ana, Status: FamilyMemberStatus.Invited));
        _context.UserPreferences.Add(new UserPreferences { UserId = _ana, UpdatedAt = _time.GetUtcNow().UtcDateTime });
        _context.RefreshTokens.AddRange(Token(Guid.NewGuid()), Token(Guid.NewGuid()));
        var toAna = Invitation(family.Id, "ana@example.com", _bob);
        var pendingFromAna = Invitation(family.Id, "dan@example.com", _ana);
        var acceptedFromAna = Invitation(family.Id, "erin@example.com", _ana);
        acceptedFromAna.AcceptedAt = _time.GetUtcNow().UtcDateTime;
        _context.FamilyInvitations.AddRange(toAna, pendingFromAna, acceptedFromAna);
        _context.SaveChanges();

        var response = await DeleteAsync();

        Assert.IsTrue(response!.IsValid, string.Join(", ", response.Errors?.SelectMany(e => e.Value) ?? []));
        await using var fresh = _factory.CreateContext();
        Assert.IsFalse(await fresh.Users.AnyAsync(u => u.Id == _ana));
        Assert.IsFalse(await fresh.UserKeys.AnyAsync(k => k.UserId == _ana));
        Assert.IsFalse(await fresh.UserPreferences.AnyAsync(p => p.UserId == _ana));
        Assert.IsFalse(await fresh.RefreshTokens.AnyAsync(t => t.UserId == _ana));
        Assert.IsFalse(await fresh.FamilyMembers.AnyAsync(m => m.UserId == _ana));
        Assert.IsTrue(await fresh.FamilyMembers.AnyAsync(m => m.FamilyId == invitedFamily.Id && m.UserId == _cleo));
        Assert.IsFalse(await fresh.FamilyInvitations.AnyAsync(i => i.Id == toAna.Id));
        Assert.IsNotNull((await fresh.FamilyInvitations.SingleAsync(i => i.Id == pendingFromAna.Id)).RevokedAt);
        Assert.IsNull((await fresh.FamilyInvitations.SingleAsync(i => i.Id == acceptedFromAna.Id)).RevokedAt);
        Assert.IsTrue(await fresh.Users.AnyAsync(u => u.Id == _bob));
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == "ana@example.com" && m.Subject.EndsWith("Your account was deleted")));

        var audit = await fresh.AuditLogs.Where(a => a.ActorUserId == _ana).ToListAsync();
        var deleted = audit.Single(a => a.Action == AuditAction.AccountDeleted);
        Assert.AreEqual(_ana, deleted.TargetId);
        Assert.AreEqual("""{"familiesLeft":1,"invitationsRevoked":1,"signedOutSessions":2}""", deleted.Details);
        Assert.AreEqual(family.Id, audit.Single(a => a.Action == AuditAction.FamilyLeft).TargetId);
    }

    [TestMethod]
    public async Task The_email_can_register_again_afterwards()
    {
        await DeleteAsync();

        var again = _context.AddUser("ana@example.com");

        Assert.AreNotEqual(_ana, again);
    }

    [TestMethod]
    public async Task Audit_entries_keep_the_user_id_but_no_personal_data()
    {
        _context.AuditLogs.AddRange(
            Entry(AuditAction.SignedIn, _ana, AuditTargetType.User, _ana, """{"deviceName":"Ana's laptop"}"""),
            Entry(AuditAction.ItemUpdated, _ana, AuditTargetType.Item, Guid.NewGuid(), """{"vaultId":"x","revision":2}"""),
            Entry(AuditAction.VaultMemberUpdated, _bob, AuditTargetType.User, _ana, null),
            Entry(AuditAction.SignedIn, _bob, AuditTargetType.User, _bob, """{"deviceName":"Bob's phone"}"""));
        _context.SaveChanges();

        await DeleteAsync();

        var entries = await ReadAsync(c => c.AuditLogs.AsNoTracking().ToListAsync());
        var about = entries.Where(e => e.ActorUserId == _ana || e.TargetId == _ana).ToList();
        Assert.IsTrue(about.All(e => e.IpAddress is null && e.UserAgent is null));
        Assert.AreEqual("{}", about.Single(e => e.Action == AuditAction.SignedIn).Details);
        Assert.AreEqual("""{"vaultId":"x","revision":2}""", about.Single(e => e.Action == AuditAction.ItemUpdated).Details);
        var bobs = entries.Single(e => e.ActorUserId == _bob && e.Action == AuditAction.SignedIn);
        Assert.AreEqual("10.0.0.1", bobs.IpAddress);
        Assert.AreEqual("""{"deviceName":"Bob's phone"}""", bobs.Details);
    }

    [TestMethod]
    public async Task Signed_out_sessions_are_forgotten_at_once()
    {
        var session = Guid.NewGuid();
        _context.RefreshTokens.Add(Token(session));
        _context.SaveChanges();
        var validator = new SessionValidator(_context, _cache, _time);
        Assert.IsTrue(await validator.IsActiveAsync(_ana, session, CancellationToken.None));

        await DeleteAsync(validator);

        Assert.IsFalse(await validator.IsActiveAsync(_ana, session, CancellationToken.None));
    }

    [TestMethod]
    public void Personal_detail_properties_are_dropped_and_others_kept()
    {
        Assert.AreEqual("""{"sessionId":"s"}""", AuditPersonalData.RemoveFrom("""{"sessionId":"s","deviceName":"Laptop"}"""));
        Assert.AreEqual("""{"found":true}""", AuditPersonalData.RemoveFrom("""{"found":true}"""));
        Assert.AreEqual("[1]", AuditPersonalData.RemoveFrom("[1]"));
    }

    private Task<AccountDeletionBlockersDto> BlockersAsync()
    {
        var query = new GetAccountDeletionBlockersQuery();
        query.SetExecutingUser(TestCurrentUser.Create(_ana));
        return new GetAccountDeletionBlockersQueryHandler(_context, _time).Handle(query, CancellationToken.None);
    }

    private Task<CommandResponse<AccountDeletionBlockersDto>?> DeleteAsync(SessionValidator? validator = null)
    {
        var command = new DeleteAccountCommand();
        command.SetExecutingUser(TestCurrentUser.Create(_ana));
        var requestInfo = Substitute.For<IRequestInfoService>();
        requestInfo.IpAddress.Returns("10.0.0.9");
        requestInfo.UserAgent.Returns("Browser");
        var audit = new AuditService(_context, requestInfo, Substitute.For<ICurrentUserService>(), _time);
        var users = UserManagerFactory.Create(_context);
        var eraser = new AccountEraser(_context, users, audit, validator ?? new SessionValidator(_context, _cache, _time));
        return new DeleteAccountCommandHandler(_context, users, audit, _email, eraser, _time)
            .Handle(command, CancellationToken.None);
    }

    private async Task<T> ReadAsync<T>(Func<ApplicationDbContext, Task<T>> read)
    {
        await using var fresh = _factory.CreateContext();
        return await read(fresh);
    }

    private RefreshToken Token(Guid sessionId) => new()
    {
        Id = Guid.NewGuid(),
        UserId = _ana,
        TokenHash = RandomNumberGenerator.GetBytes(32),
        SessionId = sessionId,
        SecurityStamp = "stamp",
        CreatedAt = _time.GetUtcNow().UtcDateTime,
        LastUsedAt = _time.GetUtcNow().UtcDateTime,
        ExpiresAt = _time.GetUtcNow().UtcDateTime.AddDays(30),
    };

    private FamilyInvitation Invitation(Guid familyId, string email, Guid invitedBy) => new()
    {
        Id = Guid.NewGuid(),
        FamilyId = familyId,
        Email = email,
        NormalizedEmail = email.ToUpperInvariant(),
        Role = FamilyRole.Member,
        TokenHash = RandomNumberGenerator.GetBytes(32),
        InvitedByUserId = invitedBy,
        CreatedAt = _time.GetUtcNow().UtcDateTime,
        ExpiresAt = _time.GetUtcNow().UtcDateTime.AddDays(7),
    };

    private AuditLog Entry(AuditAction action, Guid actor, AuditTargetType targetType, Guid targetId, string? details) => new()
    {
        Id = Guid.NewGuid(),
        ActorUserId = actor,
        Action = action,
        TargetType = targetType,
        TargetId = targetId,
        Timestamp = _time.GetUtcNow().UtcDateTime,
        IpAddress = "10.0.0.1",
        UserAgent = "Browser",
        Details = details,
    };
}