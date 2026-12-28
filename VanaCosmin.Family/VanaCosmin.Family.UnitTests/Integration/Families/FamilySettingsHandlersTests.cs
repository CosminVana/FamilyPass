using Microsoft.EntityFrameworkCore;
using NSubstitute;
using VanaCosmin.Family.Application.Families;
using VanaCosmin.Family.Application.Families.Commands.DeleteFamily;
using VanaCosmin.Family.Application.Families.Commands.LeaveFamily;
using VanaCosmin.Family.Application.Families.Commands.UpdateFamily;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Families;

[TestClass]
public sealed class FamilySettingsHandlersTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IAuditService _audit = Substitute.For<IAuditService>();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly Guid _owner;
    private readonly Guid _admin;
    private readonly Guid _kid;
    private readonly Guid _outsider;
    private readonly FamilyEntity _family;

    public FamilySettingsHandlersTests()
    {
        _context = _factory.CreateContext();
        _owner = _context.AddUser("owner@example.com");
        _admin = _context.AddUser("admin@example.com");
        _kid = _context.AddUser("kid@example.com");
        _outsider = _context.AddUser("outsider@example.com");
        foreach (var user in new[] { _owner, _admin, _kid, _outsider })
            _context.AddUserKeys(user);
        _family = _context.AddFamily(_owner,
            new VaultSeeding.FamilyPerson(_admin, FamilyRole.Admin),
            new VaultSeeding.FamilyPerson(_kid));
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

    private FamilyAccessService Access => new(_context);

    private async Task<CommandResponse<FamilyDto>?> RenameAsync(Guid user, string name, byte[]? rowVersion = null)
    {
        _context.ChangeTracker.Clear();
        var current = rowVersion ?? (await _context.Families.AsNoTracking().SingleAsync(f => f.Id == _family.Id)).RowVersion;
        return await new UpdateFamilyCommandHandler(_context, Access, _audit)
            .Handle(As(new UpdateFamilyCommand { FamilyId = _family.Id, Family = new() { Name = name, RowVersion = current } }, user), CancellationToken.None);
    }

    private async Task<CommandResponse<FamilyVaultsDto>?> LeaveAsync(Guid user)
    {
        _context.ChangeTracker.Clear();
        return await new LeaveFamilyCommandHandler(_context, _audit, _email, _time)
            .Handle(As(new LeaveFamilyCommand { FamilyId = _family.Id }, user), CancellationToken.None);
    }

    private async Task<CommandResponse<FamilyVaultsDto>?> DeleteAsync(Guid user)
    {
        _context.ChangeTracker.Clear();
        return await new DeleteFamilyCommandHandler(_context, Access, _audit)
            .Handle(As(new DeleteFamilyCommand { FamilyId = _family.Id }, user), CancellationToken.None);
    }

    [TestMethod]
    public async Task Owner_and_admins_rename_the_family_members_cannot()
    {
        var renamed = await RenameAsync(_admin, "  The Vanas ");
        Assert.IsTrue(renamed!.IsValid);
        Assert.AreEqual("The Vanas", renamed.Result!.Name);
        await _audit.Received(1).LogAsync(AuditAction.FamilyRenamed, AuditTargetType.Family, _family.Id, null, _admin, Arg.Any<CancellationToken>());

        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => RenameAsync(_kid, "Mine"));
        Assert.IsNull(await RenameAsync(_outsider, "Mine"));
    }

    [TestMethod]
    public async Task A_stale_row_version_is_a_conflict_with_the_current_family()
    {
        var response = await RenameAsync(_owner, "Other", [1, 2, 3, 4, 5, 6, 7, 8]);

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors!.ContainsKey(FamilyErrors.ConflictKey));
        Assert.AreEqual(_family.Name, response.Result!.Name);
    }

    [TestMethod]
    public async Task The_owner_cannot_leave_without_transferring_ownership()
    {
        var response = await LeaveAsync(_owner);

        Assert.AreEqual(FamilyErrors.OwnerLeave, response!.Errors![FamilyErrors.ConflictKey].Single());
        Assert.IsTrue(await _context.FamilyMembers.AnyAsync(m => m.UserId == _owner));
    }

    [TestMethod]
    public async Task The_only_manager_of_a_family_vault_cannot_leave_and_learns_which_vaults()
    {
        var adminsVault = _context.AddFamilyVault(_family.Id, _admin, new VaultSeeding.Member(_kid, VaultPermission.View));

        var response = await LeaveAsync(_admin);

        Assert.AreEqual(FamilyErrors.LeaveManagers, response!.Errors![FamilyErrors.ConflictKey].Single());
        CollectionAssert.AreEqual(new[] { adminsVault.Id }, response.Result!.VaultIds);
        Assert.IsTrue(await _context.FamilyMembers.AnyAsync(m => m.UserId == _admin));
    }

    [TestMethod]
    public async Task Leaving_removes_the_member_from_every_family_vault_and_flags_rotation()
    {
        var familyVault = _context.AddFamilyVault(_family.Id, _owner, new VaultSeeding.Member(_kid, VaultPermission.Edit));
        var otherFamilyVault = _context.AddFamilyVault(_family.Id, _owner, new VaultSeeding.Member(_kid, VaultPermission.View));
        var shared = _context.AddVault(_owner, new VaultSeeding.Member(_kid, VaultPermission.View));

        var response = await LeaveAsync(_kid);

        Assert.IsTrue(response!.IsValid);
        CollectionAssert.AreEquivalent(new[] { familyVault.Id, otherFamilyVault.Id }, response.Result!.VaultIds);
        Assert.IsFalse(await _context.FamilyMembers.AnyAsync(m => m.UserId == _kid));
        Assert.IsFalse(await _context.VaultMembers.AnyAsync(m => m.UserId == _kid && m.VaultId != shared.Id));
        Assert.IsTrue(await _context.VaultMembers.AnyAsync(m => m.UserId == _kid && m.VaultId == shared.Id));
        Assert.AreEqual(2, await _context.Vaults.CountAsync(v => v.OwnerFamilyId == _family.Id && v.RotationPending));
        Assert.IsFalse((await _context.Vaults.SingleAsync(v => v.Id == shared.Id)).RotationPending);
        await _audit.Received(1).LogAsync(AuditAction.FamilyLeft, AuditTargetType.Family, _family.Id, Arg.Any<Application.Shared.Audit.IAuditDetails>(), _kid, Arg.Any<CancellationToken>());
        Assert.IsNull(await LeaveAsync(_kid));
    }

    [TestMethod]
    public async Task Deleting_is_refused_while_the_family_has_vaults_and_lists_them()
    {
        var vault = _context.AddFamilyVault(_family.Id, _admin);

        var response = await DeleteAsync(_owner);

        Assert.IsTrue(response!.Errors!.ContainsKey(FamilyErrors.ConflictKey));
        CollectionAssert.AreEqual(new[] { vault.Id }, response.Result!.VaultIds);
        Assert.IsTrue(await _context.Families.AnyAsync(f => f.Id == _family.Id));
    }

    [TestMethod]
    public async Task Only_the_owner_deletes_and_members_and_invitations_go_with_the_family()
    {
        _context.FamilyInvitations.Add(new FamilyInvitation
        {
            Id = Guid.NewGuid(),
            FamilyId = _family.Id,
            Email = "new@example.com",
            NormalizedEmail = "NEW@EXAMPLE.COM",
            Role = FamilyRole.Member,
            TokenHash = new byte[32],
            InvitedByUserId = _owner,
            CreatedAt = _time.GetUtcNow().UtcDateTime,
            ExpiresAt = _time.GetUtcNow().UtcDateTime.AddDays(7),
        });
        await _context.SaveChangesAsync();

        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => DeleteAsync(_admin));
        var response = await DeleteAsync(_owner);

        Assert.IsTrue(response!.IsValid);
        Assert.IsFalse(await _context.Families.AnyAsync());
        Assert.IsFalse(await _context.FamilyMembers.AnyAsync());
        Assert.IsFalse(await _context.FamilyInvitations.AnyAsync());
        await _audit.Received(1).LogAsync(AuditAction.FamilyDeleted, AuditTargetType.Family, _family.Id, null, _owner, Arg.Any<CancellationToken>());
    }
}