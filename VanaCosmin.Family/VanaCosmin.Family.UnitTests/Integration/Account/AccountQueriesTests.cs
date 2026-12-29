using Microsoft.EntityFrameworkCore;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Queries.GetAccountKeys;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Queries.GetVaults;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Account;

[TestClass]
public sealed class AccountQueriesTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly Guid _ana = Guid.NewGuid();
    private readonly Guid _bob = Guid.NewGuid();

    public AccountQueriesTests()
    {
        _context = _factory.CreateContext();
        AddUser(_ana, "ana@example.com");
        AddUser(_bob, "bob@example.com");
        _context.SaveChanges();
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private void AddUser(Guid id, string email)
    {
        _context.Users.Add(new ApplicationUser { Id = id, UserName = email, NormalizedUserName = email.ToUpperInvariant() });
        _context.UserKeys.Add(new UserKeys
        {
            UserId = id,
            KdfAlgorithm = KdfAlgorithm.Argon2id,
            KdfSalt = new byte[16],
            KdfMemoryKiB = 64 * 1024,
            KdfIterations = 3,
            EncryptedAccountKey = TestServerKey.Protect(id, CryptoBlobFactory.WrappedKey()),
            AccountKeyAuthHash = new byte[32],
            AccountKeyVersion = 1,
            MasterPasswordVersion = 1,
            PublicEncryptionKey = new byte[32],
            PublicSigningKey = new byte[32],
            PublicKeySignature = new byte[64],
            EncryptedPrivateEncryptionKey = CryptoBlobFactory.WrappedKey(),
            EncryptedPrivateSigningKey = CryptoBlobFactory.WrappedKey(),
        });
    }

    private Vault AddVault(VaultType type, Guid owner, params (Guid User, DateTime? ExpiresAt)[] members)
    {
        var vault = new Vault
        {
            Id = Guid.NewGuid(),
            Type = type,
            OwnerUserId = owner,
            EncryptedMetadata = CryptoBlobFactory.Create(256),
            EncryptedRoster = CryptoBlobFactory.Create(256),
            RosterVersion = 1,
            CurrentKeyVersion = 1,
            CreatedAt = _time.GetUtcNow().UtcDateTime,
        };
        _context.Vaults.Add(vault);
        foreach (var (user, expiresAt) in members)
            _context.VaultMembers.Add(new VaultMember
            {
                VaultId = vault.Id,
                UserId = user,
                Permission = user == owner ? VaultPermission.Manage : VaultPermission.View,
                Status = VaultMemberStatus.Active,
                InvitedByUserId = owner,
                KeyVersion = 1,
                WrapType = WrapType.AccountKey,
                EncryptedVaultKey = CryptoBlobFactory.WrappedKey(),
                ExpiresAt = expiresAt,
            });
        _context.SaveChanges();
        return vault;
    }

    private async Task<AccountKeysDto?> KeysOf(Guid? user)
    {
        var query = new GetAccountKeysQuery();
        if (user is not null)
            query.SetExecutingUser(TestCurrentUser.Create(user));
        return await new GetAccountKeysQueryHandler(_context, TestServerKey.Protector).Handle(query, CancellationToken.None);
    }

    private async Task<VaultDto[]> VaultsOf(Guid? user)
    {
        var query = new GetVaultsQuery();
        if (user is not null)
            query.SetExecutingUser(TestCurrentUser.Create(user));
        return (await new GetVaultsQueryHandler(_context, new FamilyAccessService(_context), _time).Handle(query, CancellationToken.None))!;
    }

    [TestMethod]
    public async Task Keys_are_the_callers_own()
    {
        var stored = await _context.UserKeys.AsNoTracking().SingleAsync(k => k.UserId == _ana);

        var keys = await KeysOf(_ana);

        Assert.IsNotNull(keys);
        Assert.AreEqual(_ana, keys.UserId);
        Assert.AreEqual(KdfAlgorithm.Argon2id, keys.KdfAlgorithm);
        Assert.AreEqual(64 * 1024, keys.KdfMemoryKiB);
        Assert.AreEqual(3, keys.KdfIterations);
        CollectionAssert.AreEqual(TestServerKey.Unprotect(_ana, stored.EncryptedAccountKey), keys.EncryptedAccountKey);
        CollectionAssert.AreEqual(stored.EncryptedPrivateSigningKey, keys.EncryptedPrivateSigningKey);
        Assert.AreEqual(1, keys.AccountKeyVersion);
        Assert.IsNull(keys.EncryptedContacts);
    }

    [TestMethod]
    public async Task Keys_of_an_unauthenticated_or_unknown_caller_are_not_found()
    {
        Assert.IsNull(await KeysOf(null));
        Assert.IsNull(await KeysOf(Guid.NewGuid()));
    }

    [TestMethod]
    public void The_auth_key_hash_is_never_part_of_the_keys_response() =>
        Assert.IsNull(typeof(AccountKeysDto).GetProperty("AccountKeyAuthHash"));

    [TestMethod]
    public async Task Vaults_exclude_other_users_rows()
    {
        var mine = AddVault(VaultType.Personal, _ana, (_ana, null));
        AddVault(VaultType.Personal, _bob, (_bob, null));
        var shared = AddVault(VaultType.Shared, _bob, (_bob, null), (_ana, null));

        var vaults = await VaultsOf(_ana);

        CollectionAssert.AreEquivalent(new[] { mine.Id, shared.Id }, vaults.Select(v => v.Id).ToArray());
        Assert.AreEqual(VaultPermission.Manage, vaults.Single(v => v.Id == mine.Id).Membership.Permission);
        Assert.AreEqual(VaultPermission.View, vaults.Single(v => v.Id == shared.Id).Membership.Permission);
    }

    [TestMethod]
    public async Task Vaults_carry_the_callers_key_copy_and_the_vault_versions()
    {
        var vault = AddVault(VaultType.Personal, _ana, (_ana, null));
        var member = await _context.VaultMembers.AsNoTracking().SingleAsync();

        var dto = (await VaultsOf(_ana)).Single();

        Assert.AreEqual(VaultType.Personal, dto.Type);
        Assert.AreEqual(_ana, dto.OwnerUserId);
        Assert.IsNull(dto.OwnerFamilyId);
        CollectionAssert.AreEqual(vault.EncryptedMetadata, dto.EncryptedMetadata);
        CollectionAssert.AreEqual(vault.EncryptedRoster, dto.EncryptedRoster);
        Assert.AreEqual(1, dto.RosterVersion);
        Assert.AreEqual(1, dto.CurrentKeyVersion);
        Assert.IsFalse(dto.RotationPending);
        Assert.AreEqual(VaultMemberStatus.Active, dto.Membership.Status);
        Assert.AreEqual(WrapType.AccountKey, dto.Membership.WrapType);
        Assert.AreEqual(1, dto.Membership.KeyVersion);
        CollectionAssert.AreEqual(member.EncryptedVaultKey, dto.Membership.EncryptedVaultKey);
    }

    [TestMethod]
    public async Task Expired_memberships_are_excluded_and_future_ones_kept()
    {
        var now = _time.GetUtcNow().UtcDateTime;
        AddVault(VaultType.Shared, _bob, (_bob, null), (_ana, now.AddMinutes(-1)));
        var future = AddVault(VaultType.Shared, _bob, (_bob, null), (_ana, now.AddDays(1)));
        var atBoundary = AddVault(VaultType.Shared, _bob, (_bob, null), (_ana, now));

        var vaults = await VaultsOf(_ana);

        CollectionAssert.AreEqual(new[] { future.Id }, vaults.Select(v => v.Id).ToArray());
        Assert.IsFalse(vaults.Any(v => v.Id == atBoundary.Id), "ExpiresAt <= now means expired");
    }

    [TestMethod]
    public async Task An_unauthenticated_caller_gets_no_vaults()
    {
        AddVault(VaultType.Personal, _ana, (_ana, null));

        Assert.IsEmpty(await VaultsOf(null));
    }
}