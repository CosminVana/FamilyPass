using NSubstitute;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults;
using VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultRoster;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Vaults;

[TestClass]
public sealed class VaultRosterUpdateTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly IAuditService _audit = Substitute.For<IAuditService>();
    private readonly Guid _owner;
    private readonly Guid _editor;
    private readonly Vault _vault;

    public VaultRosterUpdateTests()
    {
        _context = _factory.CreateContext();
        _owner = _context.AddUser("owner@example.com");
        _editor = _context.AddUser("editor@example.com");
        _context.SaveChanges();
        _vault = _context.AddVault(_owner, new VaultSeeding.Member(_editor, VaultPermission.Edit));
        _context.SaveChanges();
        _context.ChangeTracker.Clear();
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private static VaultRosterDto Roster(int version) =>
        new() { EncryptedRoster = CryptoBlobFactory.Create(400), RosterVersion = version };

    private Task<CommandResponse?> UpdateAsync(Guid caller, VaultRosterDto roster)
    {
        var command = new UpdateVaultRosterCommand { VaultId = _vault.Id, Roster = roster };
        command.SetExecutingUser(TestCurrentUser.Create(caller));
        return new UpdateVaultRosterCommandHandler(_context, new VaultAccessService(_context, new TestTimeProvider()), _audit)
            .Handle(command, CancellationToken.None);
    }

    private Vault Saved()
    {
        using var fresh = _factory.CreateContext();
        return fresh.Vaults.Single(v => v.Id == _vault.Id);
    }

    [TestMethod]
    public async Task A_manager_saves_the_next_roster_and_it_is_audited()
    {
        var roster = Roster(2);

        Assert.IsTrue((await UpdateAsync(_owner, roster))!.IsValid);

        Assert.AreEqual(2, Saved().RosterVersion);
        CollectionAssert.AreEqual(roster.EncryptedRoster, Saved().EncryptedRoster);
        await _audit.Received(1).LogAsync(AuditAction.VaultRosterUpdated, AuditTargetType.Vault, _vault.Id,
            new VaultRosterAuditDetails(2), _owner, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    [DataRow(1)]
    [DataRow(3)]
    public async Task Any_other_version_is_a_conflict(int version)
    {
        var response = await UpdateAsync(_owner, Roster(version));

        Assert.IsTrue(response!.Errors!.ContainsKey(VaultErrors.ConflictKey));
        Assert.AreEqual(1, Saved().RosterVersion);
    }

    [TestMethod]
    public async Task Only_managers_may_save_a_roster()
    {
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => UpdateAsync(_editor, Roster(2)));
        Assert.IsNull(await UpdateAsync(Guid.NewGuid(), Roster(2)));
        Assert.AreEqual(1, Saved().RosterVersion);
    }

    [TestMethod]
    public async Task A_personal_vault_keeps_its_roster()
    {
        var vault = _context.Vaults.Single(v => v.Id == _vault.Id);
        vault.Type = VaultType.Personal;
        await _context.SaveChangesAsync();

        Assert.IsFalse((await UpdateAsync(_owner, Roster(2)))!.IsValid);
        Assert.AreEqual(1, Saved().RosterVersion);
    }

    [TestMethod]
    public async Task The_validator_refuses_a_missing_vault_roster_or_version()
    {
        var validator = new UpdateVaultRosterCommandValidator();

        Assert.IsTrue((await validator.ValidateAsync(new UpdateVaultRosterCommand { VaultId = _vault.Id, Roster = Roster(2) })).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(new UpdateVaultRosterCommand { Roster = Roster(2) })).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(new UpdateVaultRosterCommand { VaultId = _vault.Id, Roster = Roster(1) })).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(new UpdateVaultRosterCommand { VaultId = _vault.Id, Roster = new() { RosterVersion = 2 } })).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(new UpdateVaultRosterCommand { VaultId = _vault.Id, Roster = null! })).IsValid);
    }
}