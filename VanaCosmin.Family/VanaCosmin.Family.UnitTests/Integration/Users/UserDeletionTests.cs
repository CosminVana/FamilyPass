using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using NSubstitute;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Users;
using VanaCosmin.Family.Application.Users.Commands.DeleteUser;
using VanaCosmin.Family.Application.Users.Dto;
using VanaCosmin.Family.Application.Users.Queries.GetUserDeletionPreview;
using VanaCosmin.Family.Common.Identity;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Infrastructure.Services.Email;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;
using FamilyPerson = VanaCosmin.Family.UnitTests.TestHelpers.VaultSeeding.FamilyPerson;
using Member = VanaCosmin.Family.UnitTests.TestHelpers.VaultSeeding.Member;

namespace VanaCosmin.Family.UnitTests.Integration.Users;

[TestClass]
public sealed class UserDeletionTests : IDisposable
{
    private const string AdministratorAddress = "10.0.0.9";

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IEmailOutbox _outbox = Substitute.For<IEmailOutbox>();
    private readonly List<EmailMessage> _sent = [];
    private readonly MemoryCache _cache = new(new MemoryCacheOptions());
    private readonly Guid _admin;
    private readonly Guid _ana;
    private readonly Guid _bob;
    private readonly Guid _cleo;

    public UserDeletionTests()
    {
        _outbox.PostAsync(Arg.Do<EmailMessage>(_sent.Add), Arg.Any<CancellationToken>()).Returns(Task.CompletedTask);
        _context = _factory.CreateContext();
        _admin = AddPerson("admin@example.com");
        _ana = AddPerson("ana@example.com");
        _bob = AddPerson("bob@example.com");
        _cleo = AddPerson("cleo@example.com");
        GiveRole(_admin, Roles.GlobalAdministrator);
    }

    private DateTime Now => _time.GetUtcNow().UtcDateTime;

    public void Dispose()
    {
        _cache.Dispose();
        _context.Dispose();
        _factory.Dispose();
    }

    [TestMethod]
    public async Task Only_a_global_administrator_can_preview_or_delete()
    {
        GiveRole(_bob, Roles.Administrator);

        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => PreviewAsync("ana@example.com", actor: _bob));
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => DeleteAsync(actor: _bob));

        Assert.IsTrue(await ExistsAsync(_ana));
    }

    [TestMethod]
    public async Task A_role_that_was_taken_away_no_longer_counts()
    {
        await _context.UserRoles.Where(r => r.UserId == _admin).ExecuteDeleteAsync();

        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => DeleteAsync());
    }

    [TestMethod]
    public async Task An_administrator_cannot_delete_the_own_account_here()
    {
        var response = await DeleteAsync(userId: _admin);

        Assert.AreEqual(UserErrors.DeleteSelf, response!.Errors![nameof(DeleteUserCommand.UserId)].Single());
        Assert.IsTrue(await ExistsAsync(_admin));
    }

    [TestMethod]
    public async Task Nobody_is_found_for_an_unknown_email_or_id()
    {
        Assert.IsNull(await PreviewAsync("nobody@example.com"));
        Assert.IsNull(await DeleteAsync(userId: Guid.NewGuid()));
    }

    [TestMethod]
    public async Task The_preview_sorts_everything_the_person_has()
    {
        AddPersonalVault(_ana);
        _context.AddVault(_ana);
        _context.AddVault(_bob, new Member(_ana, VaultPermission.Edit));
        var used = _context.AddVault(_ana, new Member(_bob, VaultPermission.View), new Member(_cleo, VaultPermission.View, VaultMemberStatus.Invited));
        var owned = _context.AddFamily(_ana, new FamilyPerson(_bob), new FamilyPerson(_cleo, Status: FamilyMemberStatus.Invited));
        var familyVault = _context.AddFamilyVault(owned.Id, _ana, new Member(_bob, VaultPermission.Edit));
        var alone = _context.AddFamily(_ana);
        alone.Name = "Just me";
        var other = _context.AddFamily(_cleo, new FamilyPerson(_ana));
        other.Name = "Cleo's";
        _context.SaveChanges();

        var preview = (await PreviewAsync(" ANA@example.com "))!;

        Assert.AreEqual(_ana, preview.UserId);
        Assert.IsTrue(preview.DeletesPersonalVault);
        Assert.AreEqual(1, preview.DeletedVaultCount);
        Assert.AreEqual(1, preview.LeftVaultCount);
        CollectionAssert.AreEqual(new[] { "Just me" }, preview.DeletedFamilies.ToArray());
        CollectionAssert.AreEqual(new[] { "Cleo's" }, preview.LeftFamilies.ToArray());
        var handOver = preview.HandOvers.Single();
        Assert.AreEqual(owned.Id, handOver.FamilyId);
        CollectionAssert.AreEqual(new[] { _bob }, handOver.Candidates.Select(c => c.UserId).ToArray());
        var inUse = preview.VaultsInUse.ToDictionary(v => v.VaultId);
        Assert.HasCount(2, inUse);
        Assert.AreEqual("bob@example.com", inUse[used.Id].People.Single().Email);
        Assert.IsNull(inUse[used.Id].FamilyName);
        Assert.AreEqual("The Testers", inUse[familyVault.Id].FamilyName);
        Assert.IsTrue(await ExistsAsync(_ana));
        Assert.AreEqual(_ana, (await AuditAsync(AuditAction.UserLookup)).Single().TargetId);
    }

    [TestMethod]
    public async Task Vaults_only_this_person_uses_are_deleted_with_the_account()
    {
        var personal = AddPersonalVault(_ana);
        var invited = _context.AddVault(_ana, new Member(_bob, VaultPermission.Edit, VaultMemberStatus.Invited),
            new Member(_cleo, VaultPermission.Edit, VaultMemberStatus.PendingKey));
        var ended = _context.AddVault(_ana, new Member(_bob, VaultPermission.Edit, ExpiresAt: Now.AddMinutes(-1)));
        var bobs = _context.AddVault(_bob);

        await DeletedAsync();

        await using var fresh = _factory.CreateContext();
        CollectionAssert.AreEqual(new[] { bobs.Id }, await fresh.Vaults.Select(v => v.Id).ToArrayAsync());
        CollectionAssert.AreEquivalent(new Guid?[] { personal.Id, invited.Id, ended.Id },
            (await AuditAsync(AuditAction.VaultDeleted)).Select(a => a.TargetId).ToArray());
    }

    [TestMethod]
    public async Task The_person_leaves_the_vaults_of_others_and_their_keys_get_replaced()
    {
        var vault = _context.AddVault(_bob, new Member(_ana, VaultPermission.Edit), new Member(_cleo, VaultPermission.View));
        var expired = _context.AddVault(_bob, new Member(_ana, VaultPermission.Edit, ExpiresAt: Now.AddMinutes(-1)));

        await DeletedAsync();

        await using var fresh = _factory.CreateContext();
        var vaults = await fresh.Vaults.Include(v => v.Members).ToDictionaryAsync(v => v.Id);
        CollectionAssert.AreEquivalent(new[] { _bob, _cleo }, vaults[vault.Id].Members.Select(m => m.UserId).ToArray());
        Assert.IsTrue(vaults[vault.Id].RotationPending);
        Assert.IsTrue(vaults[expired.Id].RotationPending);
        Assert.AreEqual(2, _sent.Count(m => m.To == "bob@example.com" && m.Subject.EndsWith("Someone left a shared vault")));
        Assert.IsTrue((await AuditAsync(AuditAction.VaultMemberRemoved)).All(a => a.ActorUserId == _admin));
    }

    [TestMethod]
    public async Task An_unanswered_vault_invitation_is_cancelled_without_a_new_key()
    {
        var vault = _context.AddVault(_bob, new Member(_ana, VaultPermission.Edit, VaultMemberStatus.Invited));

        await DeletedAsync();

        await using var fresh = _factory.CreateContext();
        var left = await fresh.Vaults.Include(v => v.Members).SingleAsync(v => v.Id == vault.Id);
        Assert.AreEqual(_bob, left.Members.Single().UserId);
        Assert.IsFalse(left.RotationPending);
        Assert.AreEqual(vault.Id, (await AuditAsync(AuditAction.VaultInvitationCancelled)).Single().TargetId);
        Assert.DoesNotContain("bob@example.com", _sent.Select(m => m.To));
    }

    [TestMethod]
    public async Task A_shared_vault_of_the_person_that_others_use_stops_the_deletion()
    {
        var vault = _context.AddVault(_ana, new Member(_bob, VaultPermission.Manage));

        await RefusedAsync();
        Assert.IsTrue(await ReadAsync(c => c.Vaults.AnyAsync(v => v.Id == vault.Id)));

        _context.VaultMembers.Remove(_context.VaultMembers.Single(m => m.VaultId == vault.Id && m.UserId == _bob));
        _context.SaveChanges();
        await DeletedAsync();

        Assert.IsFalse(await ReadAsync(c => c.Vaults.AnyAsync(v => v.Id == vault.Id)));
    }

    [TestMethod]
    public async Task The_last_manager_of_a_family_vault_that_others_use_cannot_be_deleted()
    {
        var family = _context.AddFamily(_bob, new FamilyPerson(_ana));
        var vault = _context.AddFamilyVault(family.Id, _ana, new Member(_bob, VaultPermission.Edit));

        await RefusedAsync();

        _context.VaultMembers.Single(m => m.VaultId == vault.Id && m.UserId == _bob).Permission = VaultPermission.Manage;
        _context.SaveChanges();
        await DeletedAsync();

        Assert.AreEqual(_bob, await ReadAsync(c => c.VaultMembers.Where(m => m.VaultId == vault.Id).Select(m => m.UserId).SingleAsync()));
    }

    [TestMethod]
    public async Task A_family_vault_only_this_person_opens_is_deleted_and_the_family_stays()
    {
        var family = _context.AddFamily(_bob, new FamilyPerson(_ana, FamilyRole.Admin));
        _context.AddFamilyVault(family.Id, _ana);

        await DeletedAsync();

        await using var fresh = _factory.CreateContext();
        Assert.IsFalse(await fresh.Vaults.AnyAsync());
        Assert.AreEqual(_bob, (await fresh.FamilyMembers.SingleAsync(m => m.FamilyId == family.Id)).UserId);
        Assert.AreEqual(_admin, (await AuditAsync(AuditAction.FamilyMemberRemoved)).Single().ActorUserId);
    }

    [TestMethod]
    public async Task A_family_goes_to_the_chosen_member()
    {
        var family = _context.AddFamily(_ana, new FamilyPerson(_bob), new FamilyPerson(_cleo, FamilyRole.Admin));

        await DeletedAsync(new NewFamilyOwnerDto(family.Id, _bob));

        var members = await ReadAsync(c => c.FamilyMembers.Where(m => m.FamilyId == family.Id).ToDictionaryAsync(m => m.UserId, m => m.Role));
        Assert.HasCount(2, members);
        Assert.AreEqual(FamilyRole.Owner, members[_bob]);
        Assert.AreEqual(FamilyRole.Admin, members[_cleo]);
        Assert.IsTrue(_sent.Any(m => m.To == "bob@example.com" && m.Subject.Contains("You are now the owner")));
        Assert.HasCount(1, _sent.Where(m => m.To == "ana@example.com").ToList());
    }

    [TestMethod]
    public async Task A_family_with_other_members_needs_one_of_them_as_the_new_owner()
    {
        var family = _context.AddFamily(_ana, new FamilyPerson(_bob), new FamilyPerson(_cleo, Status: FamilyMemberStatus.Invited));

        await RefusedAsync();
        await RefusedAsync(new NewFamilyOwnerDto(family.Id, _cleo));
        await RefusedAsync(new NewFamilyOwnerDto(family.Id, _admin));
        await RefusedAsync(new NewFamilyOwnerDto(family.Id, _ana));
        await RefusedAsync(new NewFamilyOwnerDto(family.Id, _bob), new NewFamilyOwnerDto(Guid.NewGuid(), _bob));
    }

    [TestMethod]
    public async Task A_family_that_emptied_meanwhile_is_not_deleted_unseen()
    {
        var family = _context.AddFamily(_ana, new FamilyPerson(_bob));
        _context.FamilyMembers.Remove(_context.FamilyMembers.Single(m => m.FamilyId == family.Id && m.UserId == _bob));
        _context.SaveChanges();

        await RefusedAsync(new NewFamilyOwnerDto(family.Id, _bob));

        Assert.IsTrue(await ReadAsync(c => c.Families.AnyAsync(f => f.Id == family.Id)));
    }

    [TestMethod]
    public async Task A_family_without_other_members_is_deleted_with_its_vaults_and_invitations()
    {
        var family = _context.AddFamily(_ana, new FamilyPerson(_cleo, Status: FamilyMemberStatus.Invited));
        _context.AddFamilyVault(family.Id, _ana);
        _context.FamilyInvitations.Add(new FamilyInvitation
        {
            Id = Guid.NewGuid(),
            FamilyId = family.Id,
            Email = "dan@example.com",
            NormalizedEmail = "DAN@EXAMPLE.COM",
            Role = FamilyRole.Member,
            TokenHash = RandomNumberGenerator.GetBytes(32),
            InvitedByUserId = _ana,
            CreatedAt = Now,
            ExpiresAt = Now.AddDays(7),
        });
        _context.SaveChanges();

        await DeletedAsync();

        await using var fresh = _factory.CreateContext();
        Assert.IsFalse(await fresh.Families.AnyAsync());
        Assert.IsFalse(await fresh.FamilyMembers.AnyAsync());
        Assert.IsFalse(await fresh.FamilyInvitations.AnyAsync());
        Assert.IsFalse(await fresh.Vaults.AnyAsync());
        Assert.IsEmpty(await AuditAsync(AuditAction.FamilyMemberRemoved));
        Assert.AreEqual(family.Id, (await AuditAsync(AuditAction.FamilyDeleted)).Single().TargetId);
    }

    [TestMethod]
    public async Task Everything_personal_goes_and_the_person_is_told()
    {
        var session = Guid.NewGuid();
        _context.UserPreferences.Add(new UserPreferences { UserId = _ana, UpdatedAt = Now });
        _context.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = _ana,
            TokenHash = RandomNumberGenerator.GetBytes(32),
            SessionId = session,
            SecurityStamp = "stamp",
            CreatedAt = Now,
            LastUsedAt = Now,
            ExpiresAt = Now.AddDays(30),
        });
        _context.SaveChanges();
        var validator = new SessionValidator(_context, _cache, _time);
        Assert.IsTrue(await validator.IsActiveAsync(_ana, session, CancellationToken.None));

        await DeletedAsync();

        await using var fresh = _factory.CreateContext();
        Assert.IsFalse(await fresh.UserKeys.AnyAsync(k => k.UserId == _ana));
        Assert.IsFalse(await fresh.UserPreferences.AnyAsync(p => p.UserId == _ana));
        Assert.IsFalse(await fresh.RefreshTokens.AnyAsync(t => t.UserId == _ana));
        Assert.IsFalse(await validator.IsActiveAsync(_ana, session, CancellationToken.None));
        var told = _sent.Single(m => m.To == "ana@example.com");
        Assert.EndsWith("Your account was deleted", told.Subject);
        Assert.Contains("administrator", told.TextBody);
    }

    [TestMethod]
    public async Task The_log_keeps_who_deleted_the_account_and_from_where()
    {
        await DeletedAsync();

        var entry = (await AuditAsync(AuditAction.AccountDeletedByAdministrator)).Single();
        Assert.AreEqual(_admin, entry.ActorUserId);
        Assert.AreEqual(_ana, entry.TargetId);
        Assert.AreEqual(AdministratorAddress, entry.IpAddress);
        Assert.AreEqual("""{"familiesLeft":0,"invitationsRevoked":0,"signedOutSessions":0}""", entry.Details);
    }

    [TestMethod]
    public async Task A_vault_joined_at_the_same_moment_undoes_the_whole_deletion()
    {
        var left = _context.AddVault(_bob, new Member(_ana, VaultPermission.Edit));
        var personal = AddPersonalVault(_ana);
        var joined = _context.AddVault(_cleo);
        await using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            other.VaultMembers.Add(new VaultMember
            {
                VaultId = joined.Id,
                UserId = _ana,
                Permission = VaultPermission.View,
                Status = VaultMemberStatus.Invited,
                InvitedByUserId = _cleo,
                KeyVersion = 1,
                WrapType = WrapType.AccountKey,
            });
            other.SaveChanges();
        });

        var response = await DeleteAsync(context: racing);

        AssertRefused(response);
        Assert.IsTrue(await ExistsAsync(_ana));
        Assert.IsTrue(await ReadAsync(c => c.Vaults.AnyAsync(v => v.Id == personal.Id)));
        Assert.IsTrue(await ReadAsync(c => c.VaultMembers.AnyAsync(m => m.VaultId == left.Id && m.UserId == _ana)));
        Assert.IsEmpty(_sent);
        Assert.IsEmpty(await ReadAsync(c => c.AuditLogs.ToListAsync()));
    }

    [TestMethod]
    public async Task A_vault_somebody_just_got_the_key_of_is_not_deleted()
    {
        var vault = _context.AddVault(_ana, new Member(_bob, VaultPermission.Edit, VaultMemberStatus.PendingKey));
        await using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            other.VaultMembers.Single(m => m.VaultId == vault.Id && m.UserId == _bob).Status = VaultMemberStatus.Active;
            other.SaveChanges();
        });

        AssertRefused(await DeleteAsync(context: racing));

        Assert.IsTrue(await ReadAsync(c => c.Vaults.AnyAsync(v => v.Id == vault.Id)));
        Assert.IsTrue(await ExistsAsync(_ana));
    }

    private Guid AddPerson(string email)
    {
        var id = _context.AddUser(email);
        _context.AddUserKeys(id);
        return id;
    }

    private Vault AddPersonalVault(Guid owner)
    {
        var vault = _context.AddVault(owner);
        vault.Type = VaultType.Personal;
        _context.SaveChanges();
        return vault;
    }

    private void GiveRole(Guid userId, string role)
    {
        _context.UserRoles.Add(new UserRole { UserId = userId, RoleId = _context.Roles.Single(r => r.Name == role).Id });
        _context.SaveChanges();
    }

    private async Task DeletedAsync(params NewFamilyOwnerDto[] newOwners)
    {
        var response = await DeleteAsync(newOwners: newOwners);

        Assert.IsTrue(response!.IsValid, string.Join(", ", response.Errors?.SelectMany(e => e.Value) ?? []));
        Assert.IsFalse(await ExistsAsync(_ana));
    }

    private async Task RefusedAsync(params NewFamilyOwnerDto[] newOwners)
    {
        AssertRefused(await DeleteAsync(newOwners: newOwners));
        Assert.IsTrue(await ExistsAsync(_ana));
        Assert.IsEmpty(_sent);
    }

    private static void AssertRefused(CommandResponse? response)
    {
        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors!.ContainsKey(UserErrors.ConflictKey));
    }

    private Task<UserDeletionPreviewDto?> PreviewAsync(string email, Guid? actor = null)
    {
        var context = _factory.CreateContext();
        var query = new GetUserDeletionPreviewQuery { Email = email };
        query.SetExecutingUser(TestCurrentUser.Create(actor ?? _admin));
        return new GetUserDeletionPreviewQueryHandler(context, UserManagerFactory.Create(context), Audit(context), _time)
            .Handle(query, CancellationToken.None);
    }

    private async Task<CommandResponse?> DeleteAsync(
        Guid? userId = null, Guid? actor = null, NewFamilyOwnerDto[]? newOwners = null, ApplicationDbContext? context = null)
    {
        context ??= _factory.CreateContext();
        var command = new DeleteUserCommand { UserId = userId ?? _ana, Deletion = new UserDeletionDto { NewFamilyOwners = newOwners ?? [] } };
        command.SetExecutingUser(TestCurrentUser.Create(actor ?? _admin));
        var users = UserManagerFactory.Create(context);
        var audit = Audit(context);
        var email = new EmailService(_outbox);
        var eraser = new AccountEraser(context, users, audit, new SessionValidator(context, _cache, _time));
        var response = await new DeleteUserCommandHandler(context, users, audit, email, eraser, _time).Handle(command, CancellationToken.None);
        await email.SendQueuedAsync(CancellationToken.None);
        return response;
    }

    private AuditService Audit(ApplicationDbContext context)
    {
        var requestInfo = Substitute.For<IRequestInfoService>();
        requestInfo.IpAddress.Returns(AdministratorAddress);
        return new AuditService(context, requestInfo, Substitute.For<ICurrentUserService>(), _time);
    }

    private Task<bool> ExistsAsync(Guid userId) => ReadAsync(c => c.Users.AnyAsync(u => u.Id == userId));

    private Task<List<AuditLog>> AuditAsync(AuditAction action) => ReadAsync(c => c.AuditLogs.Where(a => a.Action == action).ToListAsync());

    private async Task<T> ReadAsync<T>(Func<ApplicationDbContext, Task<T>> read)
    {
        await using var fresh = _factory.CreateContext();
        return await read(fresh);
    }
}