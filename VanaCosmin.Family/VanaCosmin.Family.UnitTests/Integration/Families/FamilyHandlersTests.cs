using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using NSubstitute;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Families.Commands.CreateFamily;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Queries.GetFamilies;
using VanaCosmin.Family.Application.Families.Queries.GetFamily;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Commands.CreateVault;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Queries.GetVaults;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Families;

[TestClass]
public sealed class FamilyHandlersTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IAuditService _audit = Substitute.For<IAuditService>();
    private readonly Guid _owner;
    private readonly Guid _admin;
    private readonly Guid _member;
    private readonly Guid _invited;
    private readonly Guid _stranger;
    private readonly FamilyEntity _family;

    public FamilyHandlersTests()
    {
        _context = _factory.CreateContext();
        _owner = _context.AddUser("owner@example.com");
        _admin = _context.AddUser("admin@example.com");
        _member = _context.AddUser("member@example.com");
        _invited = _context.AddUser("invited@example.com");
        _stranger = _context.AddUser("stranger@example.com");
        _family = _context.AddFamily(_owner,
            new VaultSeeding.FamilyPerson(_admin, FamilyRole.Admin),
            new VaultSeeding.FamilyPerson(_member),
            new VaultSeeding.FamilyPerson(_invited, Status: FamilyMemberStatus.Invited));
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

    private Task<CommandResponse<FamilyDto>> CreateFamilyAsync(Guid user, string name) =>
        new CreateFamilyCommandHandler(_context, _audit, _time)
            .Handle(As(new CreateFamilyCommand { Family = new CreateFamilyDto { Name = name } }, user), CancellationToken.None);

    private Task<FamilyDto[]> FamiliesOf(Guid user) =>
        new GetFamiliesQueryHandler(_context).Handle(As(new GetFamiliesQuery(), user), CancellationToken.None);

    private Task<FamilyDto?> FamilyAsync(Guid user, Guid familyId) =>
        new GetFamilyQueryHandler(_context).Handle(As(new GetFamilyQuery { Id = familyId }, user), CancellationToken.None);

    private Task<CommandResponse<VaultDto>?> CreateFamilyVaultAsync(Guid user, Guid familyId) =>
        new CreateVaultCommandHandler(_context, new FamilyAccessService(_context), _audit, new RegistrationIdReservations(new MemoryCache(new MemoryCacheOptions())), _time)
            .Handle(As(new CreateVaultCommand
            {
                Vault = new CreateVaultDto
                {
                    Id = Guid.NewGuid(),
                    Type = VaultType.Family,
                    FamilyId = familyId,
                    EncryptedMetadata = CryptoBlobFactory.Create(256),
                    EncryptedRoster = CryptoBlobFactory.Create(256),
                    RosterVersion = 1,
                    OwnVaultKey = CryptoBlobFactory.WrappedKey(),
                },
            }, user), CancellationToken.None);

    private Task<VaultDto[]?> VaultsOf(Guid user, Guid? familyId) =>
        new GetVaultsQueryHandler(_context, new FamilyAccessService(_context), _time)
            .Handle(As(new GetVaultsQuery { FamilyId = familyId }, user), CancellationToken.None);

    [TestMethod]
    public async Task Creating_a_family_makes_the_caller_its_owner_and_audits_it()
    {
        var response = await CreateFamilyAsync(_stranger, "  The Vanas  ");

        Assert.IsTrue(response.IsValid);
        Assert.AreEqual("The Vanas", response.Result!.Name);
        Assert.AreEqual(FamilyRole.Owner, response.Result.MyRole);
        Assert.AreEqual(1, response.Result.MemberCount);
        var row = await _context.FamilyMembers.AsNoTracking().SingleAsync(m => m.FamilyId == response.Result.Id);
        Assert.AreEqual(_stranger, row.UserId);
        Assert.AreEqual(FamilyMemberStatus.Accepted, row.Status);
        await _audit.Received(1).LogAsync(AuditAction.FamilyCreated, AuditTargetType.Family, response.Result.Id, null, _stranger, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task A_family_has_exactly_one_owner()
    {
        _context.FamilyMembers.Add(new FamilyMember
        {
            FamilyId = _family.Id,
            UserId = _stranger,
            Role = FamilyRole.Owner,
            Status = FamilyMemberStatus.Accepted,
            InvitedByUserId = _owner,
            InvitedAt = _time.GetUtcNow().UtcDateTime,
        });

        await Assert.ThrowsExactlyAsync<DbUpdateException>(() => _context.SaveChangesAsync());
    }

    [TestMethod]
    public async Task Only_accepted_members_see_the_family_with_their_role()
    {
        Assert.AreEqual(FamilyRole.Owner, (await FamiliesOf(_owner)).Single().MyRole);
        Assert.AreEqual(FamilyRole.Admin, (await FamiliesOf(_admin)).Single().MyRole);
        var seen = (await FamiliesOf(_member)).Single();
        Assert.AreEqual(FamilyRole.Member, seen.MyRole);
        Assert.AreEqual(3, seen.MemberCount);
        Assert.AreEqual("The Testers", seen.Name);
        Assert.IsEmpty(await FamiliesOf(_invited));
        Assert.IsEmpty(await FamiliesOf(_stranger));

        Assert.IsNotNull(await FamilyAsync(_member, _family.Id));
        Assert.IsNull(await FamilyAsync(_invited, _family.Id));
        Assert.IsNull(await FamilyAsync(_stranger, _family.Id));
        Assert.IsNull(await FamilyAsync(_owner, Guid.NewGuid()));
    }

    [TestMethod]
    public async Task The_owner_and_admins_create_family_vaults()
    {
        foreach (var user in new[] { _owner, _admin })
        {
            var response = await CreateFamilyVaultAsync(user, _family.Id);

            Assert.IsTrue(response!.IsValid);
            var vault = await _context.Vaults.AsNoTracking().SingleAsync(v => v.Id == response.Result!.Id);
            Assert.AreEqual(VaultType.Family, vault.Type);
            Assert.AreEqual(_family.Id, vault.OwnerFamilyId);
            Assert.IsNull(vault.OwnerUserId);
            var membership = await _context.VaultMembers.AsNoTracking().SingleAsync(m => m.VaultId == vault.Id);
            Assert.AreEqual(user, membership.UserId);
            Assert.AreEqual(VaultPermission.Manage, membership.Permission);
        }
    }

    [TestMethod]
    public async Task A_plain_member_is_forbidden_and_outsiders_get_not_found()
    {
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => CreateFamilyVaultAsync(_member, _family.Id));
        Assert.IsNull(await CreateFamilyVaultAsync(_invited, _family.Id));
        Assert.IsNull(await CreateFamilyVaultAsync(_stranger, _family.Id));
        Assert.IsNull(await CreateFamilyVaultAsync(_owner, Guid.NewGuid()));
        Assert.IsFalse(await _context.Vaults.AnyAsync(v => v.Type == VaultType.Family));
    }

    [TestMethod]
    public async Task The_vault_list_filters_by_family_and_only_shows_vaults_the_caller_belongs_to()
    {
        var shared = _context.AddVault(_member);
        var familyVault = _context.AddFamilyVault(_family.Id, _owner, new VaultSeeding.Member(_member, VaultPermission.View));
        var ownerOnly = _context.AddFamilyVault(_family.Id, _owner);

        CollectionAssert.AreEquivalent(new[] { shared.Id, familyVault.Id }, (await VaultsOf(_member, null))!.Select(v => v.Id).ToArray());
        Assert.AreEqual(familyVault.Id, (await VaultsOf(_member, _family.Id))!.Single().Id);
        CollectionAssert.AreEquivalent(new[] { familyVault.Id, ownerOnly.Id }, (await VaultsOf(_owner, _family.Id))!.Select(v => v.Id).ToArray());
        Assert.IsEmpty((await VaultsOf(_admin, _family.Id))!);
        Assert.IsNull(await VaultsOf(_stranger, _family.Id));
        Assert.IsNull(await VaultsOf(_invited, _family.Id));
    }
}