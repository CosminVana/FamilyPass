using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Vaults;

[TestClass]
public sealed class VaultModelTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly Guid _userId = Guid.NewGuid();

    public VaultModelTests()
    {
        _context = _factory.CreateContext();
        _context.Users.Add(new ApplicationUser { Id = _userId, UserName = "ana@example.com", NormalizedUserName = "ANA@EXAMPLE.COM" });
        _context.SaveChanges();
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private static Vault NewVault(VaultType type, Guid? ownerUserId, Guid? ownerFamilyId = null) => new()
    {
        Id = Guid.NewGuid(),
        Type = type,
        OwnerUserId = ownerUserId,
        OwnerFamilyId = ownerFamilyId,
        EncryptedMetadata = CryptoBlobFactory.Create(256),
        EncryptedRoster = CryptoBlobFactory.Create(256),
        RosterVersion = 1,
        CurrentKeyVersion = 1,
    };

    [TestMethod]
    public async Task A_user_can_have_only_one_personal_vault()
    {
        _context.Vaults.Add(NewVault(VaultType.Personal, _userId));
        await _context.SaveChangesAsync();

        _context.Vaults.Add(NewVault(VaultType.Personal, _userId));

        await Assert.ThrowsAsync<DbUpdateException>(() => _context.SaveChangesAsync());
    }

    [TestMethod]
    public async Task A_user_can_own_shared_vaults_next_to_the_personal_one()
    {
        _context.Vaults.AddRange(NewVault(VaultType.Personal, _userId), NewVault(VaultType.Shared, _userId), NewVault(VaultType.Shared, _userId));

        await _context.SaveChangesAsync();

        Assert.AreEqual(3, await _context.Vaults.CountAsync());
    }

    [TestMethod]
    [DataRow(VaultType.Personal, false, false)]
    [DataRow(VaultType.Personal, true, true)]
    [DataRow(VaultType.Shared, false, true)]
    [DataRow(VaultType.Family, true, false)]
    [DataRow(VaultType.Family, false, false)]
    public async Task A_vault_has_exactly_one_owner_matching_its_type(VaultType type, bool userOwner, bool familyOwner)
    {
        _context.Vaults.Add(NewVault(type, userOwner ? _userId : null, familyOwner ? Guid.NewGuid() : null));

        await Assert.ThrowsAsync<DbUpdateException>(() => _context.SaveChangesAsync());
    }

    [TestMethod]
    public async Task A_family_vault_needs_only_the_family_owner()
    {
        var family = _context.AddFamily(_userId);
        _context.Vaults.Add(NewVault(VaultType.Family, null, family.Id));

        await _context.SaveChangesAsync();

        Assert.AreEqual(1, await _context.Vaults.CountAsync());
    }

    [TestMethod]
    public async Task A_family_vault_needs_an_existing_family_which_cannot_be_deleted_while_it_owns_vaults()
    {
        _context.Vaults.Add(NewVault(VaultType.Family, null, Guid.NewGuid()));
        await Assert.ThrowsExactlyAsync<DbUpdateException>(() => _context.SaveChangesAsync());
        _context.ChangeTracker.Clear();

        var family = _context.AddFamily(_userId);
        _context.Vaults.Add(NewVault(VaultType.Family, null, family.Id));
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();

        await Assert.ThrowsAsync<System.Data.Common.DbException>(() => _context.Families.ExecuteDeleteAsync());
    }

    [TestMethod]
    public async Task Deleting_a_vault_deletes_its_members_but_its_owner_cannot_be_deleted_first()
    {
        var vault = NewVault(VaultType.Personal, _userId);
        vault.Members.Add(new VaultMember { UserId = _userId, Permission = VaultPermission.Manage, Status = VaultMemberStatus.Active, InvitedByUserId = _userId, KeyVersion = 1, WrapType = WrapType.AccountKey, EncryptedVaultKey = CryptoBlobFactory.WrappedKey() });
        _context.Vaults.Add(vault);
        await _context.SaveChangesAsync();

        _context.ChangeTracker.Clear();

        await Assert.ThrowsAsync<System.Data.Common.DbException>(() => _context.Users.ExecuteDeleteAsync());

        _context.Vaults.Remove(await _context.Vaults.SingleAsync());
        await _context.SaveChangesAsync();
        Assert.AreEqual(0, await _context.VaultMembers.CountAsync());
    }

    [TestMethod]
    public async Task Concurrent_updates_of_a_vault_are_detected_by_its_row_version()
    {
        var vault = NewVault(VaultType.Personal, _userId);
        _context.Vaults.Add(vault);
        await _context.SaveChangesAsync();

        await using var other = _factory.CreateContext();
        var otherCopy = await other.Vaults.SingleAsync();
        otherCopy.RosterVersion = 2;
        await other.SaveChangesAsync();

        vault.RosterVersion = 2;
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => _context.SaveChangesAsync());
    }

    private VaultMember NewMember(Guid vaultId, Guid userId) => new()
    {
        VaultId = vaultId,
        UserId = userId,
        Permission = VaultPermission.View,
        Status = VaultMemberStatus.Invited,
        InvitedByUserId = _userId,
        KeyVersion = 1,
        WrapType = WrapType.AccountKey,
    };

    private Guid AddOtherUser()
    {
        var id = Guid.NewGuid();
        _context.Users.Add(new ApplicationUser { Id = id, UserName = "bob@example.com", NormalizedUserName = "BOB@EXAMPLE.COM" });
        _context.SaveChanges();
        return id;
    }

    [TestMethod]
    public async Task A_personal_vault_can_only_ever_have_its_owner_as_member()
    {
        var bob = AddOtherUser();
        var vault = NewVault(VaultType.Personal, _userId);
        _context.Vaults.Add(vault);
        _context.VaultMembers.Add(NewMember(vault.Id, _userId));
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();

        _context.VaultMembers.Add(NewMember(vault.Id, bob));
        await Assert.ThrowsAsync<InvalidOperationException>(() => _context.SaveChangesAsync());
        Assert.Throws<InvalidOperationException>(() => _context.SaveChanges());

        _context.ChangeTracker.Clear();
        Assert.AreEqual(1, await _context.VaultMembers.CountAsync());
    }

    [TestMethod]
    public async Task A_new_personal_vault_with_someone_else_as_member_is_refused()
    {
        var bob = AddOtherUser();
        var vault = NewVault(VaultType.Personal, _userId);
        _context.Vaults.Add(vault);
        _context.VaultMembers.Add(NewMember(vault.Id, bob));

        await Assert.ThrowsAsync<InvalidOperationException>(() => _context.SaveChangesAsync());
    }

    [TestMethod]
    public async Task A_shared_vault_takes_other_members()
    {
        var bob = AddOtherUser();
        var vault = NewVault(VaultType.Shared, _userId);
        _context.Vaults.Add(vault);
        _context.VaultMembers.Add(NewMember(vault.Id, _userId));
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();

        _context.VaultMembers.Add(NewMember(vault.Id, bob));
        await _context.SaveChangesAsync();

        Assert.AreEqual(2, await _context.VaultMembers.CountAsync());
    }
}