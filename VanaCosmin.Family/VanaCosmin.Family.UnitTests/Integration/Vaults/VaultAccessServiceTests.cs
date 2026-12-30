using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Vaults;

[TestClass]
public sealed class VaultAccessServiceTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly VaultAccessService _service;
    private readonly Guid _owner;
    private readonly Guid _stranger;

    public VaultAccessServiceTests()
    {
        _context = _factory.CreateContext();
        _owner = _context.AddUser("owner@example.com");
        _stranger = _context.AddUser("stranger@example.com");
        _service = new VaultAccessService(_context, _time);
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private Guid AddMember(string email, VaultPermission permission, out Vault vault, VaultMemberStatus status = VaultMemberStatus.Active, DateTime? expiresAt = null)
    {
        var user = _context.AddUser(email);
        vault = _context.AddVault(_owner, new VaultSeeding.Member(user, permission, status, expiresAt));
        return user;
    }

    [TestMethod]
    public async Task An_active_member_gets_their_permission_and_the_vault_facts()
    {
        var user = AddMember("a@example.com", VaultPermission.Edit, out var vault);

        var membership = await _service.GetMembershipAsync(vault.Id, user, CancellationToken.None);

        Assert.IsNotNull(membership);
        Assert.AreEqual(VaultPermission.Edit, membership.Permission);
        Assert.AreEqual(VaultType.Shared, membership.VaultType);
        Assert.AreEqual(1, membership.CurrentKeyVersion);
    }

    [TestMethod]
    public async Task Non_members_and_unknown_vaults_get_nothing()
    {
        var vault = _context.AddVault(_owner);

        Assert.IsNull(await _service.RequireViewAsync(vault.Id, _stranger, CancellationToken.None));
        Assert.IsNull(await _service.RequireViewAsync(Guid.NewGuid(), _owner, CancellationToken.None));
    }

    [TestMethod]
    [DataRow(VaultMemberStatus.Invited)]
    [DataRow(VaultMemberStatus.PendingKey)]
    public async Task Members_who_are_not_active_yet_get_nothing(VaultMemberStatus status)
    {
        var user = AddMember("a@example.com", VaultPermission.Manage, out var vault, status);

        Assert.IsNull(await _service.GetMembershipAsync(vault.Id, user, CancellationToken.None));
        Assert.IsNull(await _service.RequireViewAsync(vault.Id, user, CancellationToken.None));
    }

    [TestMethod]
    public async Task Lists_only_the_vaults_that_are_accessible_now()
    {
        var user = _context.AddUser("a@example.com");
        VaultSeeding.Member Member(VaultMemberStatus status = VaultMemberStatus.Active, DateTime? expiresAt = null) =>
            new(user, VaultPermission.View, status, expiresAt);
        var open = _context.AddVault(_owner, Member(expiresAt: _time.Now.UtcDateTime.AddMinutes(1)));
        var ended = _context.AddVault(_owner, Member(expiresAt: _time.Now.UtcDateTime));
        var invited = _context.AddVault(_owner, Member(VaultMemberStatus.Invited));
        var foreign = _context.AddVault(_owner);
        _context.AddVault(_owner, Member());

        var accessible = await _service.GetAccessibleAsync([open.Id, ended.Id, invited.Id, foreign.Id], user, CancellationToken.None);

        CollectionAssert.AreEquivalent(new[] { open.Id }, accessible.ToArray());
    }

    [TestMethod]
    public async Task Access_ends_exactly_when_it_expires()
    {
        var user = AddMember("a@example.com", VaultPermission.Edit, out var vault, expiresAt: _time.GetUtcNow().UtcDateTime.AddMinutes(10));

        Assert.IsNotNull(await _service.GetMembershipAsync(vault.Id, user, CancellationToken.None));

        _time.Advance(TimeSpan.FromMinutes(10));
        Assert.IsNull(await _service.GetMembershipAsync(vault.Id, user, CancellationToken.None), "ExpiresAt <= now is expired");
        Assert.IsNull(await _service.RequireEditAsync(vault.Id, user, CancellationToken.None));
    }

    [TestMethod]
    [DataRow(VaultPermission.View, true, false, false)]
    [DataRow(VaultPermission.Edit, true, true, false)]
    [DataRow(VaultPermission.Manage, true, true, true)]
    public async Task Each_permission_includes_the_lower_ones(VaultPermission permission, bool view, bool edit, bool manage)
    {
        var user = AddMember("a@example.com", permission, out var vault);

        await AssertAllowed(view, () => _service.RequireViewAsync(vault.Id, user, CancellationToken.None));
        await AssertAllowed(edit, () => _service.RequireEditAsync(vault.Id, user, CancellationToken.None));
        await AssertAllowed(manage, () => _service.RequireManageAsync(vault.Id, user, CancellationToken.None));
    }

    private static async Task AssertAllowed(bool allowed, Func<Task<VaultMembership?>> require)
    {
        if (allowed)
            Assert.IsNotNull(await require());
        else
            await Assert.ThrowsAsync<ForbiddenException>(require);
    }
}