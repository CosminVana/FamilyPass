using Microsoft.EntityFrameworkCore;
using NSubstitute;
using VanaCosmin.Family.Application.Families;
using VanaCosmin.Family.Application.Families.Commands.RemoveFamilyMember;
using VanaCosmin.Family.Application.Families.Commands.TransferFamilyOwnership;
using VanaCosmin.Family.Application.Families.Commands.UpdateFamilyMember;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Queries.GetFamilyMembers;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Families;

[TestClass]
public sealed class FamilyMemberHandlersTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IAuditService _audit = Substitute.For<IAuditService>();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly List<EmailMessage> _sent = [];
    private readonly Guid _owner;
    private readonly Guid _admin;
    private readonly Guid _member;
    private readonly Guid _kid;
    private readonly FamilyEntity _family;

    public FamilyMemberHandlersTests()
    {
        _context = _factory.CreateContext();
        _owner = _context.AddUser("owner@example.com");
        _admin = _context.AddUser("admin@example.com");
        _member = _context.AddUser("member@example.com");
        _kid = _context.AddUser("kid@example.com");
        foreach (var user in new[] { _owner, _admin, _member, _kid })
            _context.AddUserKeys(user);
        _family = _context.AddFamily(_owner,
            new VaultSeeding.FamilyPerson(_admin, FamilyRole.Admin),
            new VaultSeeding.FamilyPerson(_member),
            new VaultSeeding.FamilyPerson(_kid));
        _email.When(e => e.Enqueue(Arg.Any<EmailMessage>())).Do(call => _sent.Add(call.Arg<EmailMessage>()));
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

    private Task<FamilyMemberDto[]?> MembersAsync(Guid user) =>
        new GetFamilyMembersQueryHandler(_context, Access, _time)
            .Handle(As(new GetFamilyMembersQuery { FamilyId = _family.Id }, user), CancellationToken.None);

    private async Task<CommandResponse?> SetRoleAsync(Guid user, Guid target, FamilyRole role)
    {
        _context.ChangeTracker.Clear();
        return await new UpdateFamilyMemberCommandHandler(_context, Access, _audit)
            .Handle(As(new UpdateFamilyMemberCommand { FamilyId = _family.Id, UserId = target, Member = new() { Role = role } }, user), CancellationToken.None);
    }

    private async Task<CommandResponse<FamilyMemberRemovalDto>?> RemoveAsync(Guid user, Guid target)
    {
        _context.ChangeTracker.Clear();
        return await new RemoveFamilyMemberCommandHandler(_context, Access, _audit, _email, _time)
            .Handle(As(new RemoveFamilyMemberCommand { FamilyId = _family.Id, UserId = target }, user), CancellationToken.None);
    }

    private async Task<CommandResponse?> TransferAsync(Guid user, Guid newOwner)
    {
        _context.ChangeTracker.Clear();
        return await new TransferFamilyOwnershipCommandHandler(_context, Access, _audit, _email)
            .Handle(As(new TransferFamilyOwnershipCommand { FamilyId = _family.Id, Transfer = new() { NewOwnerId = newOwner } }, user), CancellationToken.None);
    }

    private Task<FamilyRole> RoleOf(Guid user) =>
        _context.FamilyMembers.AsNoTracking().Where(m => m.UserId == user).Select(m => m.Role).SingleAsync();

    [TestMethod]
    public async Task Members_see_everyone_with_only_the_family_vaults_they_are_in_themselves()
    {
        var everyone = _context.AddFamilyVault(_family.Id, _owner,
            new VaultSeeding.Member(_member, VaultPermission.View), new VaultSeeding.Member(_kid, VaultPermission.View));
        var parents = _context.AddFamilyVault(_family.Id, _owner, new VaultSeeding.Member(_admin, VaultPermission.Manage));

        var seenByMember = (await MembersAsync(_member))!;
        var seenByOwner = (await MembersAsync(_owner))!;

        Assert.HasCount(4, seenByMember);
        Assert.AreEqual(FamilyRole.Owner, seenByMember[0].Role);
        CollectionAssert.AreEquivalent(new[] { everyone.Id }, seenByMember.Single(m => m.UserId == _owner).VaultIds);
        CollectionAssert.AreEquivalent(new[] { everyone.Id, parents.Id }, seenByOwner.Single(m => m.UserId == _owner).VaultIds);
        Assert.IsNull(await MembersAsync(_context.AddUser("stranger@example.com")));
    }

    [TestMethod]
    public async Task Admins_switch_roles_between_admin_and_member_but_never_the_owners()
    {
        Assert.IsTrue((await SetRoleAsync(_admin, _member, FamilyRole.Admin))!.IsValid);
        Assert.AreEqual(FamilyRole.Admin, await RoleOf(_member));
        Assert.IsTrue((await SetRoleAsync(_owner, _admin, FamilyRole.Member))!.IsValid);
        Assert.AreEqual(FamilyRole.Member, await RoleOf(_admin));

        Assert.IsFalse((await SetRoleAsync(_member, _owner, FamilyRole.Member))!.IsValid);
        Assert.AreEqual(FamilyRole.Owner, await RoleOf(_owner));
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => SetRoleAsync(_kid, _member, FamilyRole.Member));
        Assert.IsNull(await SetRoleAsync(_owner, Guid.NewGuid(), FamilyRole.Admin));
        await _audit.Received(2).LogAsync(AuditAction.FamilyMemberRoleChanged, AuditTargetType.Family, _family.Id,
            Arg.Any<FamilyMemberAuditDetails>(), Arg.Any<Guid?>(), Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public void Nobody_becomes_owner_through_a_role_change()
    {
        var validator = new UpdateFamilyMemberCommandValidator();
        var command = new UpdateFamilyMemberCommand { FamilyId = _family.Id, UserId = _member, Member = new() { Role = FamilyRole.Owner } };

        Assert.IsFalse(validator.Validate(command).IsValid);
    }

    [TestMethod]
    public async Task Removing_a_member_removes_them_from_every_family_vault_and_flags_rotation()
    {
        var everyone = _context.AddFamilyVault(_family.Id, _owner, new VaultSeeding.Member(_kid, VaultPermission.Edit));
        var invitedOnly = _context.AddFamilyVault(_family.Id, _admin,
            new VaultSeeding.Member(_kid, VaultPermission.View, VaultMemberStatus.Invited));
        var kidsOwnShared = _context.AddVault(_kid);
        var otherFamily = _context.AddFamily(_kid);
        var otherFamilyVault = _context.AddFamilyVault(otherFamily.Id, _kid);

        var response = await RemoveAsync(_admin, _kid);

        Assert.IsTrue(response!.IsValid);
        CollectionAssert.AreEquivalent(new[] { everyone.Id, invitedOnly.Id }, response.Result!.VaultIds);
        Assert.IsFalse(await _context.FamilyMembers.AnyAsync(m => m.FamilyId == _family.Id && m.UserId == _kid));
        Assert.IsFalse(await _context.VaultMembers.AnyAsync(m => m.UserId == _kid && (m.VaultId == everyone.Id || m.VaultId == invitedOnly.Id)));
        var vaults = await _context.Vaults.AsNoTracking().ToDictionaryAsync(v => v.Id, v => v.RotationPending);
        Assert.IsTrue(vaults[everyone.Id]);
        Assert.IsFalse(vaults[invitedOnly.Id]);
        Assert.IsTrue(await _context.VaultMembers.AnyAsync(m => m.UserId == _kid && m.VaultId == kidsOwnShared.Id));
        Assert.IsTrue(await _context.VaultMembers.AnyAsync(m => m.UserId == _kid && m.VaultId == otherFamilyVault.Id));
        Assert.IsTrue(_sent.Any(m => m.To == "kid@example.com" && m.Subject.Contains("removed", StringComparison.Ordinal)));
        Assert.IsTrue(_sent.Any(m => m.To == "owner@example.com"));
        await _audit.Received(1).LogAsync(AuditAction.FamilyMemberRemoved, AuditTargetType.Family, _family.Id,
            Arg.Is<FamilyMemberAuditDetails>(d => d.MemberUserId == _kid), _admin, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task The_owner_and_the_caller_cannot_be_removed_and_plain_members_cannot_remove()
    {
        Assert.IsFalse((await RemoveAsync(_admin, _owner))!.IsValid);
        Assert.IsFalse((await RemoveAsync(_admin, _admin))!.IsValid);
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => RemoveAsync(_member, _kid));
        Assert.AreEqual(4, await _context.FamilyMembers.CountAsync());
    }

    [TestMethod]
    public async Task The_owner_transfers_ownership_to_an_accepted_member_and_becomes_admin()
    {
        Assert.IsTrue((await TransferAsync(_owner, _member))!.IsValid);

        Assert.AreEqual(FamilyRole.Owner, await RoleOf(_member));
        Assert.AreEqual(FamilyRole.Admin, await RoleOf(_owner));
        Assert.IsTrue(_sent.Any(m => m.To == "owner@example.com"));
        Assert.IsTrue(_sent.Any(m => m.To == "member@example.com" && m.Subject.Contains("owner", StringComparison.Ordinal)));
        await _audit.Received(1).LogAsync(AuditAction.FamilyOwnershipTransferred, AuditTargetType.Family, _family.Id,
            Arg.Is<FamilyMemberAuditDetails>(d => d.MemberUserId == _member), _owner, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Only_the_owner_transfers_and_only_to_another_accepted_member()
    {
        var invited = _context.AddUser("invited@example.com");
        _context.FamilyMembers.Add(new FamilyMember
        {
            FamilyId = _family.Id,
            UserId = invited,
            Role = FamilyRole.Member,
            Status = FamilyMemberStatus.Invited,
            InvitedByUserId = _owner,
            InvitedAt = _time.GetUtcNow().UtcDateTime,
        });
        await _context.SaveChangesAsync();

        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => TransferAsync(_admin, _member));
        Assert.IsFalse((await TransferAsync(_owner, invited))!.IsValid);
        Assert.IsFalse((await TransferAsync(_owner, _owner))!.IsValid);
        Assert.IsFalse((await TransferAsync(_owner, Guid.NewGuid()))!.IsValid);
        Assert.AreEqual(FamilyRole.Owner, await RoleOf(_owner));
    }

    [TestMethod]
    public void Transferring_ownership_requires_step_up()
    {
        Assert.IsTrue(typeof(TransferFamilyOwnershipCommand).IsDefined(typeof(RequiresStepUpAttribute), inherit: true));
    }
}