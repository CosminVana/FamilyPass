using Microsoft.EntityFrameworkCore;
using NSubstitute;
using VanaCosmin.Family.Application.Families.Commands.RemoveFamilyMember;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults;
using VanaCosmin.Family.Application.Vaults.Commands.InviteVaultMember;
using VanaCosmin.Family.Application.Vaults.Commands.LeaveVault;
using VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultMember;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Queries.GetVault;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Families;

[TestClass]
public sealed class FamilyVaultRulesTests : IDisposable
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
    private readonly Vault _parentsOnly;

    public FamilyVaultRulesTests()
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
        _parentsOnly = _context.AddFamilyVault(_family.Id, _owner);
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

    private VaultAccessService Access => new(_context, _time);

    private Task<CommandResponse<VaultMemberDto>?> InviteAsync(Guid invitee) =>
        new InviteVaultMemberCommandHandler(_context, Access, _audit, _email, _time)
            .Handle(As(new InviteVaultMemberCommand
            {
                VaultId = _parentsOnly.Id,
                Invite = new VaultInviteDto
                {
                    UserId = invitee,
                    Permission = VaultPermission.Manage,
                    EncryptedRoster = CryptoBlobFactory.Create(512),
                    RosterVersion = 2,
                },
            }, _owner), CancellationToken.None);

    [TestMethod]
    public async Task Only_accepted_family_members_can_be_invited_to_a_family_vault()
    {
        var outsider = await InviteAsync(_outsider);
        Assert.AreEqual(VaultErrors.NotFamilyMember, outsider!.Errors![nameof(VaultInviteDto.UserId)].Single());

        Assert.IsTrue((await InviteAsync(_admin))!.IsValid);
    }

    [TestMethod]
    public async Task An_admin_who_is_not_a_member_cannot_open_the_vault()
    {
        var asAdmin = await new GetVaultQueryHandler(_context, Access, _time)
            .Handle(As(new GetVaultQuery { Id = _parentsOnly.Id }, _admin), CancellationToken.None);
        var asKid = await new GetVaultQueryHandler(_context, Access, _time)
            .Handle(As(new GetVaultQuery { Id = _parentsOnly.Id }, _kid), CancellationToken.None);

        Assert.IsNull(asAdmin);
        Assert.IsNull(asKid);
    }

    [TestMethod]
    public async Task The_only_manager_of_a_family_vault_cannot_leave_or_step_down_even_alone()
    {
        var leave = await new LeaveVaultCommandHandler(_context, _audit, _email, _time)
            .Handle(As(new LeaveVaultCommand { VaultId = _parentsOnly.Id }, _owner), CancellationToken.None);
        Assert.IsFalse(leave!.IsValid);
        Assert.AreEqual(VaultErrors.FamilyVaultManager, leave.Errors!.Values.Single().Single());

        var demote = await new UpdateVaultMemberCommandHandler(_context, Access, _audit, _time)
            .Handle(As(new UpdateVaultMemberCommand
            {
                VaultId = _parentsOnly.Id,
                UserId = _owner,
                Update = new VaultMemberUpdateDto
                {
                    Permission = VaultPermission.Edit,
                    EncryptedRoster = CryptoBlobFactory.Create(512),
                    RosterVersion = 2,
                },
            }, _owner), CancellationToken.None);
        Assert.IsFalse(demote!.IsValid);
        Assert.IsTrue(await _context.VaultMembers.AnyAsync(m => m.VaultId == _parentsOnly.Id && m.Permission == VaultPermission.Manage));
    }

    [TestMethod]
    public async Task Removing_the_only_manager_of_a_family_vault_from_the_family_is_refused()
    {
        var adminsVault = _context.AddFamilyVault(_family.Id, _admin);

        var response = await new RemoveFamilyMemberCommandHandler(_context, new FamilyAccessService(_context), _audit, _email, _time)
            .Handle(As(new RemoveFamilyMemberCommand { FamilyId = _family.Id, UserId = _admin }, _owner), CancellationToken.None);

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(await _context.VaultMembers.AnyAsync(m => m.VaultId == adminsVault.Id && m.UserId == _admin));
        Assert.IsTrue(await _context.FamilyMembers.AnyAsync(m => m.UserId == _admin));
    }

    [TestMethod]
    public async Task A_shared_vault_manager_alone_may_still_leave()
    {
        var shared = _context.AddVault(_kid);

        Assert.IsFalse(await VaultRosters.WouldLoseLastManagerAsync(_context.VaultMembers, shared.Id, _kid, _time.GetUtcNow().UtcDateTime, CancellationToken.None));
        Assert.IsTrue(await VaultRosters.WouldLoseLastManagerAsync(_context.VaultMembers, shared.Id, _kid, _time.GetUtcNow().UtcDateTime, CancellationToken.None, keepOneManager: true));
    }
}