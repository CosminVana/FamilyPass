using Microsoft.EntityFrameworkCore;
using NSubstitute;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults;
using VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultMember;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Maintenance;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Vaults;

[TestClass]
public sealed class VaultMemberUpdateAndExpiryTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IAuditService _audit = Substitute.For<IAuditService>();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly Guid _owner;
    private readonly Guid _editor;
    private readonly Guid _guest;
    private readonly Vault _vault;

    public VaultMemberUpdateAndExpiryTests()
    {
        _context = _factory.CreateContext();
        _owner = _context.AddUser("owner@example.com");
        _editor = _context.AddUser("editor@example.com");
        _guest = _context.AddUser("guest@example.com");
        _context.Users.Single(u => u.Id == _guest).DisplayName = "Babysitter";
        _context.SaveChanges();
        _vault = _context.AddVault(_owner,
            new VaultSeeding.Member(_editor, VaultPermission.Edit),
            new VaultSeeding.Member(_guest, VaultPermission.View, ExpiresAt: _time.GetUtcNow().UtcDateTime.AddDays(7)));
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private VaultAccessService Access => new(_context, _time);

    private Task<CommandResponse?> UpdateAsync(Guid caller, Guid userId, VaultPermission permission, DateTime? expiresAt = null,
        int rosterVersion = 2, Guid? vaultId = null)
    {
        var command = new UpdateVaultMemberCommand
        {
            VaultId = vaultId ?? _vault.Id,
            UserId = userId,
            Update = new VaultMemberUpdateDto
            {
                Permission = permission,
                ExpiresAt = expiresAt,
                EncryptedRoster = CryptoBlobFactory.Create(512),
                RosterVersion = rosterVersion,
            },
        };
        command.SetExecutingUser(TestCurrentUser.Create(caller));
        return new UpdateVaultMemberCommandHandler(_context, Access, _audit, _time).Handle(command, CancellationToken.None);
    }

    private async Task<VaultMember?> MemberAsync(Guid userId, Guid? vaultId = null)
    {
        var id = vaultId ?? _vault.Id;
        await using var fresh = _factory.CreateContext();
        return await fresh.VaultMembers.AsNoTracking().SingleOrDefaultAsync(m => m.VaultId == id && m.UserId == userId);
    }

    private async Task<Vault> VaultAsync()
    {
        await using var fresh = _factory.CreateContext();
        return await fresh.Vaults.AsNoTracking().SingleAsync(v => v.Id == _vault.Id);
    }

    [TestMethod]
    public async Task A_manager_changes_permission_and_access_end_with_the_next_roster()
    {
        var end = _time.GetUtcNow().UtcDateTime.AddDays(3);

        var response = await UpdateAsync(_owner, _editor, VaultPermission.View, end);

        Assert.IsTrue(response!.IsValid);
        var member = await MemberAsync(_editor);
        Assert.AreEqual(VaultPermission.View, member!.Permission);
        Assert.AreEqual(end, member.ExpiresAt);
        Assert.AreEqual(2, (await VaultAsync()).RosterVersion);
        await _audit.Received(1).LogAsync(AuditAction.VaultMemberUpdated, AuditTargetType.Vault, _vault.Id,
            new VaultMemberUpdateAuditDetails(_editor, "View", end), _owner, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task A_stale_roster_version_is_a_conflict_and_changes_nothing()
    {
        var response = await UpdateAsync(_owner, _editor, VaultPermission.Manage, rosterVersion: 3);

        Assert.IsTrue(response!.Errors!.ContainsKey(VaultErrors.ConflictKey));
        Assert.AreEqual(VaultPermission.Edit, (await MemberAsync(_editor))!.Permission);
        Assert.AreEqual(1, (await VaultAsync()).RosterVersion);
    }

    [TestMethod]
    public async Task Only_managers_change_members_and_strangers_get_404()
    {
        var stranger = _context.AddUser("stranger@example.com");

        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => UpdateAsync(_editor, _guest, VaultPermission.Edit));
        Assert.IsNull(await UpdateAsync(stranger, _editor, VaultPermission.View));
        Assert.IsNull(await UpdateAsync(_owner, stranger, VaultPermission.View));
    }

    [TestMethod]
    public async Task The_last_manager_cannot_step_down_or_expire_while_others_remain()
    {
        var family = _context.AddFamily(_owner);
        var vaultId = _context.AddFamilyVault(family.Id, _owner, new VaultSeeding.Member(_editor, VaultPermission.Edit)).Id;

        var downgrade = await UpdateAsync(_owner, _owner, VaultPermission.Edit, vaultId: vaultId);
        var expiring = await UpdateAsync(_owner, _owner, VaultPermission.Manage, _time.GetUtcNow().UtcDateTime.AddDays(1), vaultId: vaultId);

        Assert.AreEqual(VaultErrors.LastManager, downgrade!.Errors![nameof(VaultMemberUpdateDto.Permission)].Single());
        Assert.IsFalse(expiring!.IsValid);
        Assert.AreEqual(VaultPermission.Manage, (await MemberAsync(_owner, vaultId))!.Permission);

        Assert.IsTrue((await UpdateAsync(_owner, _editor, VaultPermission.Manage, vaultId: vaultId))!.IsValid);
        Assert.IsTrue((await UpdateAsync(_owner, _owner, VaultPermission.Edit, rosterVersion: 3, vaultId: vaultId))!.IsValid);
        Assert.AreEqual(VaultPermission.Edit, (await MemberAsync(_owner, vaultId))!.Permission);
    }

    [TestMethod]
    [DataRow(VaultPermission.Edit, false)]
    [DataRow(VaultPermission.View, false)]
    [DataRow(VaultPermission.Manage, true)]
    public async Task Nobody_lowers_the_owner_or_sets_an_end_for_them(VaultPermission permission, bool ends)
    {
        Assert.IsTrue((await UpdateAsync(_owner, _editor, VaultPermission.Manage))!.IsValid);
        DateTime? end = ends ? _time.GetUtcNow().UtcDateTime.AddDays(1) : null;

        var byManager = await UpdateAsync(_editor, _owner, permission, end, rosterVersion: 3);
        var byOwner = await UpdateAsync(_owner, _owner, permission, end, rosterVersion: 3);

        Assert.AreEqual(VaultErrors.OwnerAccess, byManager!.Errors![nameof(VaultMemberUpdateDto.Permission)].Single());
        Assert.AreEqual(VaultErrors.OwnerAccess, byOwner!.Errors![nameof(VaultMemberUpdateDto.Permission)].Single());
        var owner = await MemberAsync(_owner);
        Assert.AreEqual((VaultPermission.Manage, (DateTime?)null), (owner!.Permission, owner.ExpiresAt));
        Assert.AreEqual(2, (await VaultAsync()).RosterVersion);
    }

    [TestMethod]
    public async Task An_access_end_must_be_in_the_future()
    {
        var response = await UpdateAsync(_owner, _editor, VaultPermission.Edit, _time.GetUtcNow().UtcDateTime.AddMinutes(-1));

        Assert.AreEqual(VaultErrors.ExpiresInPast, response!.Errors![nameof(VaultMemberUpdateDto.ExpiresAt)].Single());
    }

    [TestMethod]
    public async Task A_downgraded_member_can_no_longer_edit()
    {
        Assert.IsNotNull(await Access.RequireEditAsync(_vault.Id, _editor, CancellationToken.None));

        await UpdateAsync(_owner, _editor, VaultPermission.View);

        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => new VaultAccessService(_factory.CreateContext(), _time)
            .RequireEditAsync(_vault.Id, _editor, CancellationToken.None));
    }

    [TestMethod]
    public async Task Access_ends_on_the_dot_even_before_the_job_runs()
    {
        Assert.IsNotNull(await Access.RequireViewAsync(_vault.Id, _guest, CancellationToken.None));

        _time.Advance(TimeSpan.FromDays(7));

        Assert.IsNull(await Access.RequireViewAsync(_vault.Id, _guest, CancellationToken.None));
        Assert.IsNotNull(await MemberAsync(_guest));
    }

    [TestMethod]
    public async Task The_expiry_job_removes_expired_members_flags_rotation_and_notifies_managers()
    {
        var item = new Item
        {
            Id = Guid.NewGuid(),
            VaultId = _vault.Id,
            EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
            ItemKeyVaultKeyVersion = 1,
            EncryptedPayload = CryptoBlobFactory.Create(256),
            Revision = 1,
            CreatedByUserId = _owner,
            UpdatedByUserId = _owner,
            CreatedAt = _time.GetUtcNow().UtcDateTime,
            UpdatedAt = _time.GetUtcNow().UtcDateTime,
        };
        _context.Items.Add(item);
        _context.UserItemPreferences.Add(new UserItemPreference { UserId = _guest, ItemId = item.Id, IsFavorite = true });
        _context.UserItemPreferences.Add(new UserItemPreference { UserId = _editor, ItemId = item.Id, IsFavorite = true });
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();
        var job = new VaultAccessExpiryJob(_context, _audit, _email, _time);

        Assert.AreEqual(0, await job.RunAsync(CancellationToken.None));
        _time.Advance(TimeSpan.FromDays(7));
        var removed = await job.RunAsync(CancellationToken.None);

        Assert.AreEqual(1, removed);
        Assert.IsNull(await MemberAsync(_guest));
        Assert.IsNotNull(await MemberAsync(_editor));
        Assert.IsTrue((await VaultAsync()).RotationPending);
        await using var fresh = _factory.CreateContext();
        CollectionAssert.AreEqual(new[] { _editor }, await fresh.UserItemPreferences.Select(p => p.UserId).ToArrayAsync());
        await _audit.Received(1).LogAsync(AuditAction.VaultMemberExpired, AuditTargetType.Vault, _vault.Id,
            new VaultMemberAuditDetails(_guest, "View"), null, Arg.Any<CancellationToken>());
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == "owner@example.com" && m.TextBody.Contains("Babysitter")));
        _email.DidNotReceive().Enqueue(Arg.Is<EmailMessage>(m => m.To == "editor@example.com"));
    }

    [TestMethod]
    public async Task An_invitation_nobody_answered_for_seven_days_is_removed_quietly()
    {
        var now = _time.GetUtcNow().UtcDateTime;
        var invited = await AddMemberAsync("invited@example.com", VaultMemberStatus.Invited, now);
        var waiting = await AddMemberAsync("waiting@example.com", VaultMemberStatus.PendingKey, now);
        var invitedLater = await AddMemberAsync("later@example.com", VaultMemberStatus.Invited, now.AddMinutes(1));
        await _context.VaultMembers.Where(m => m.UserId == _guest).ExecuteDeleteAsync();
        var job = new VaultAccessExpiryJob(_context, _audit, _email, _time);

        _time.Advance(TimeSpan.FromDays(7) - TimeSpan.FromSeconds(1));
        Assert.AreEqual(0, await job.RunAsync(CancellationToken.None));
        _time.Advance(TimeSpan.FromSeconds(1));
        Assert.AreEqual(1, await job.RunAsync(CancellationToken.None));

        Assert.IsNull(await MemberAsync(invited));
        Assert.IsNotNull(await MemberAsync(waiting));
        Assert.IsNotNull(await MemberAsync(invitedLater));
        Assert.IsFalse((await VaultAsync()).RotationPending);
        await _audit.Received(1).LogAsync(AuditAction.VaultInvitationExpired, AuditTargetType.Vault, _vault.Id,
            new VaultMemberAuditDetails(invited, "View"), null, Arg.Any<CancellationToken>());
        await _audit.DidNotReceive().LogAsync(AuditAction.VaultMemberExpired, Arg.Any<AuditTargetType>(), Arg.Any<Guid?>(),
            Arg.Any<IAuditDetails>(), Arg.Any<Guid?>(), Arg.Any<CancellationToken>());
        _email.DidNotReceive().Enqueue(Arg.Any<EmailMessage>());
    }

    private async Task<Guid> AddMemberAsync(string email, VaultMemberStatus status, DateTime createdAt)
    {
        var userId = _context.AddUser(email);
        _context.VaultMembers.Add(new VaultMember
        {
            VaultId = _vault.Id,
            UserId = userId,
            Permission = VaultPermission.View,
            Status = status,
            InvitedByUserId = _owner,
            KeyVersion = 1,
            CreatedAt = createdAt,
        });
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();
        return userId;
    }

    [TestMethod]
    public async Task An_expired_invitation_is_removed_without_a_rotation()
    {
        var invited = _context.AddUser("invited@example.com");
        _context.VaultMembers.Add(new VaultMember
        {
            VaultId = _vault.Id,
            UserId = invited,
            Permission = VaultPermission.View,
            Status = VaultMemberStatus.Invited,
            InvitedByUserId = _owner,
            KeyVersion = 1,
            ExpiresAt = _time.GetUtcNow().UtcDateTime.AddHours(1),
            CreatedAt = _time.GetUtcNow().UtcDateTime,
        });
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();
        _time.Advance(TimeSpan.FromHours(2));

        Assert.AreEqual(1, await new VaultAccessExpiryJob(_context, _audit, _email, _time).RunAsync(CancellationToken.None));

        Assert.IsNull(await MemberAsync(invited));
        Assert.IsFalse((await VaultAsync()).RotationPending);
    }
}