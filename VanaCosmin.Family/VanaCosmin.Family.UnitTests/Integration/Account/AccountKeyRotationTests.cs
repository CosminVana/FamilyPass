using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using NSec.Cryptography;
using NSubstitute;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using VanaCosmin.Family.Application.Account;
using VanaCosmin.Family.Application.Account.Commands.RotateAccountKeys;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Mediator.RequestBehaviors;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Common.Crypto;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Account;

[TestClass]
public sealed class AccountKeyRotationTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly List<EmailMessage> _sent = [];
    private readonly MemoryCache _cache = new(new MemoryCacheOptions());
    private readonly byte[] _oldAuthKey = RandomNumberGenerator.GetBytes(32);
    private readonly byte[] _newAuthKey = RandomNumberGenerator.GetBytes(32);
    private readonly Key _newSigningKey = Key.Create(SignatureAlgorithm.Ed25519);
    private readonly Key _oldSigningKey = Key.Create(SignatureAlgorithm.Ed25519);
    private readonly byte[] _newEncryptionKey = RandomNumberGenerator.GetBytes(32);
    private readonly byte[] _oldContacts = CryptoBlobFactory.Create(120);
    private readonly Guid _ana;
    private readonly Guid _bob;
    private readonly Guid _currentSession = Guid.NewGuid();
    private readonly Guid _otherSession = Guid.NewGuid();

    private readonly Vault _managed;

    private readonly Item _item;
    private readonly Folder _folder;

    private readonly Vault _viewed;

    public AccountKeyRotationTests()
    {
        _context = _factory.CreateContext();
        _ana = _context.AddUser("ana@example.com");
        _bob = _context.AddUser("bob@example.com");
        var keys = _context.AddUserKeys(_ana);
        keys.AccountKeyAuthHash = SHA256.HashData(_oldAuthKey);
        keys.PublicSigningKey = _oldSigningKey.PublicKey.Export(KeyBlobFormat.RawPublicKey);
        keys.EncryptedContacts = _oldContacts;
        _context.AddUserKeys(_bob);
        _context.SaveChanges();

        _managed = _context.AddVault(_ana, new VaultSeeding.Member(_bob, VaultPermission.Edit));
        _viewed = _context.AddVault(_bob, new VaultSeeding.Member(_ana, VaultPermission.View));
        _folder = _context.AddFolder(_managed.Id);
        var now = _time.GetUtcNow().UtcDateTime;
        _item = new Item
        {
            Id = Guid.NewGuid(),
            VaultId = _managed.Id,
            EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
            ItemKeyVaultKeyVersion = 1,
            EncryptedPayload = CryptoBlobFactory.Create(256),
            Revision = 1,
            CreatedByUserId = _ana,
            UpdatedByUserId = _ana,
            CreatedAt = now,
            UpdatedAt = now,
        };
        _context.Items.Add(_item);
        _context.RefreshTokens.AddRange(Token(_currentSession), Token(_otherSession));
        _context.SaveChanges();
        _context.ChangeTracker.Clear();
        _email.When(e => e.Enqueue(Arg.Any<EmailMessage>())).Do(call => _sent.Add(call.Arg<EmailMessage>()));
    }

    public void Dispose()
    {
        _newSigningKey.Dispose();
        _oldSigningKey.Dispose();
        _cache.Dispose();
        _context.Dispose();
        _factory.Dispose();
    }

    private RefreshToken Token(Guid sessionId) => new()
    {
        Id = Guid.NewGuid(),
        UserId = _ana,
        TokenHash = RandomNumberGenerator.GetBytes(32),
        SessionId = sessionId,
        DeviceHash = sessionId.ToByteArray(),
        SecurityStamp = "stamp",
        CreatedAt = _time.GetUtcNow().UtcDateTime,
        LastUsedAt = _time.GetUtcNow().UtcDateTime,
        ExpiresAt = _time.GetUtcNow().UtcDateTime.AddDays(30),
    };

    private static byte[] Sign(Key key, string message) => SignatureAlgorithm.Ed25519.Sign(key, Encoding.UTF8.GetBytes(message));

    private byte[] NewSigningPublicKey => _newSigningKey.PublicKey.Export(KeyBlobFormat.RawPublicKey);

    private VaultRotationMemberDto SealedForBob(Key granter)
    {
        var encPub = _context.UserKeys.AsNoTracking().Single(k => k.UserId == _bob).PublicEncryptionKey;
        var sealedKey = RandomNumberGenerator.GetBytes(CryptoBlob.SealedVaultKeyLength);
        return new VaultRotationMemberDto
        {
            UserId = _bob,
            WrapType = WrapType.SealedBox,
            EncryptedVaultKey = sealedKey,
            GrantSignature = Sign(granter, SignedMessages.Grant(_managed.Id, 2, _bob, encPub, sealedKey)),
        };
    }

    private VaultRotationDto ManagedRotation(Key? granter = null) => new()
    {
        ExpectedKeyVersion = 1,
        NewKeyVersion = 2,
        EncryptedMetadata = CryptoBlobFactory.Create(200),
        EncryptedRoster = CryptoBlobFactory.Create(400),
        RosterVersion = 2,
        Members =
        [
            new VaultRotationMemberDto { UserId = _ana, WrapType = WrapType.AccountKey, EncryptedVaultKey = CryptoBlobFactory.WrappedKey() },
            SealedForBob(granter ?? _newSigningKey),
        ],
        Items =
        [
            new VaultRotationItemDto
            {
                Id = _item.Id,
                Revision = _item.Revision,
                EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
                EncryptedPayload = CryptoBlobFactory.Create(300),
            },
        ],
        Folders = [new VaultRotationFolderDto { Id = _folder.Id, EncryptedName = CryptoBlobFactory.Create(100) }],
    };

    private AccountKeyRotationDto Rotation()
    {
        var signingPublicKey = NewSigningPublicKey;
        return new AccountKeyRotationDto
        {
            ExpectedAccountKeyVersion = 1,
            NewAuthKey = _newAuthKey,
            NewSalt = RandomNumberGenerator.GetBytes(16),
            KdfMemoryKiB = 64 * 1024,
            KdfIterations = 3,
            EncryptedAccountKey = CryptoBlobFactory.WrappedKey(),
            PublicEncryptionKey = _newEncryptionKey,
            PublicSigningKey = signingPublicKey,
            PublicKeySignature = Sign(_newSigningKey, SignedMessages.PublicKeys(_ana, 2, _newEncryptionKey, signingPublicKey)),
            EncryptedPrivateEncryptionKey = CryptoBlobFactory.WrappedKey(),
            EncryptedPrivateSigningKey = CryptoBlobFactory.WrappedKey(),
            EncryptedContacts = CryptoBlobFactory.Create(120),
            OwnVaultKeys = [new RotatedOwnVaultKeyDto { VaultId = _viewed.Id, KeyVersion = 1, EncryptedVaultKey = CryptoBlobFactory.WrappedKey() }],
            VaultRotations = [new AccountVaultRotationDto { VaultId = _managed.Id, Rotation = ManagedRotation() }],
            RotationPendingVaultIds = [_viewed.Id],
        };
    }

    private Task<CommandResponse<AccountKeyVersionDto>?> RotateAsync(AccountKeyRotationDto dto)
    {
        var command = new RotateAccountKeysCommand { Rotation = dto };
        command.SetExecutingUser(TestCurrentUser.Create(_ana, extraClaims: new Claim(TokenService.SessionIdClaimType, _currentSession.ToString())));
        return new RotateAccountKeysCommandHandler(_context, Audit(_context), _email, new SessionValidator(_context, _cache, _time), TestServerKey.Protector, _time)
            .Handle(command, CancellationToken.None);
    }

    private AuditService Audit(ApplicationDbContext context) =>
        new(context, Substitute.For<IRequestInfoService>(), Substitute.For<ICurrentUserService>(), _time);

    private async Task<T> ReadAsync<T>(Func<ApplicationDbContext, Task<T>> read)
    {
        await using var fresh = _factory.CreateContext();
        return await read(fresh);
    }

    private Task<UserKeys> KeysAsync() => ReadAsync(c => c.UserKeys.AsNoTracking().SingleAsync(k => k.UserId == _ana));

    private Task<VaultMember> MembershipAsync(Guid vaultId, Guid userId) =>
        ReadAsync(c => c.VaultMembers.AsNoTracking().SingleAsync(m => m.VaultId == vaultId && m.UserId == userId));

    private Task<Vault> VaultAsync(Guid vaultId) => ReadAsync(c => c.Vaults.AsNoTracking().SingleAsync(v => v.Id == vaultId));

    private async Task AssertNothingChangedAsync()
    {
        var keys = await KeysAsync();
        Assert.AreEqual(1, keys.AccountKeyVersion);
        CollectionAssert.AreEqual(SHA256.HashData(_oldAuthKey), keys.AccountKeyAuthHash);
        CollectionAssert.AreEqual(_oldContacts, keys.EncryptedContacts);
        Assert.AreEqual(1, (await VaultAsync(_managed.Id)).CurrentKeyVersion);
        Assert.IsFalse((await VaultAsync(_viewed.Id)).RotationPending);
        Assert.IsTrue(await ReadAsync(c => c.RefreshTokens.AllAsync(t => t.RevokedAt == null)));
        Assert.IsFalse(await ReadAsync(c => c.AuditLogs.AnyAsync()));
        Assert.IsEmpty(_sent);
    }

    private static bool IsConflict(CommandResponse? response) => response!.Errors!.ContainsKey(AccountErrors.ConflictKey);

    [TestMethod]
    public void Rotation_needs_step_up_and_the_current_auth_key()
    {
        Assert.IsTrue(typeof(RotateAccountKeysCommand).IsDefined(typeof(RequiresStepUpAttribute), inherit: true));
        Assert.IsTrue(typeof(IRequiresAuthKey).IsAssignableFrom(typeof(RotateAccountKeysCommand)));
        Assert.IsFalse(typeof(RotateAccountKeysCommand).IsDefined(typeof(AuthKeyExemptAttribute), inherit: true));
    }

    [TestMethod]
    public async Task A_complete_rotation_replaces_every_key_and_rotates_the_managed_vault()
    {
        var dto = Rotation();

        var response = await RotateAsync(dto);

        Assert.IsTrue(response!.IsValid, string.Join(", ", response.Errors?.SelectMany(e => e.Value) ?? []));
        Assert.AreEqual(2, response.Result!.AccountKeyVersion);
        var keys = await KeysAsync();
        Assert.AreEqual(2, keys.AccountKeyVersion);
        Assert.AreEqual(2, keys.MasterPasswordVersion);
        Assert.AreEqual(_time.GetUtcNow().UtcDateTime, keys.AccountKeyCreatedAt);
        CollectionAssert.AreEqual(SHA256.HashData(_newAuthKey), keys.AccountKeyAuthHash);
        CollectionAssert.AreEqual(dto.EncryptedAccountKey, TestServerKey.Unprotect(_ana, keys.EncryptedAccountKey));
        CollectionAssert.AreEqual(dto.PublicEncryptionKey, keys.PublicEncryptionKey);
        CollectionAssert.AreEqual(dto.PublicSigningKey, keys.PublicSigningKey);
        CollectionAssert.AreEqual(dto.PublicKeySignature, keys.PublicKeySignature);
        CollectionAssert.AreEqual(dto.EncryptedPrivateSigningKey, keys.EncryptedPrivateSigningKey);
        CollectionAssert.AreEqual(dto.EncryptedContacts, keys.EncryptedContacts);
        CollectionAssert.AreEqual(dto.NewSalt, keys.KdfSalt);

        var managed = await VaultAsync(_managed.Id);
        Assert.AreEqual(2, managed.CurrentKeyVersion);
        var bob = await MembershipAsync(_managed.Id, _bob);
        Assert.AreEqual(2, bob.KeyVersion);
        Assert.AreEqual(_ana, bob.GrantedByUserId);
        var anaOwn = await MembershipAsync(_managed.Id, _ana);
        CollectionAssert.AreEqual(dto.VaultRotations[0].Rotation.Members[0].EncryptedVaultKey, anaOwn.EncryptedVaultKey);

        var viewed = await VaultAsync(_viewed.Id);
        Assert.IsTrue(viewed.RotationPending);
        Assert.AreEqual(1, viewed.CurrentKeyVersion);
        var anaViewer = await MembershipAsync(_viewed.Id, _ana);
        Assert.AreEqual(WrapType.AccountKey, anaViewer.WrapType);
        CollectionAssert.AreEqual(dto.OwnVaultKeys[0].EncryptedVaultKey, anaViewer.EncryptedVaultKey);
        Assert.IsNull(anaViewer.GrantSignature);
    }

    [TestMethod]
    public async Task Other_sessions_are_signed_out_audited_and_emailed()
    {
        Assert.IsTrue((await RotateAsync(Rotation()))!.IsValid);

        var tokens = await ReadAsync(c => c.RefreshTokens.AsNoTracking().ToListAsync());
        Assert.IsNotNull(tokens.Single(t => t.SessionId == _otherSession).RevokedAt);
        Assert.IsNull(tokens.Single(t => t.SessionId == _currentSession).RevokedAt);
        Assert.IsNull(tokens.Single(t => t.SessionId == _otherSession).DeviceHash);
        Assert.IsNotNull(tokens.Single(t => t.SessionId == _currentSession).DeviceHash);
        var actions = await ReadAsync(c => c.AuditLogs.Select(a => a.Action).ToListAsync());
        CollectionAssert.AreEquivalent(new[] { AuditAction.VaultKeyRotated, AuditAction.AccountKeysRotated }, actions);
        Assert.HasCount(1, _sent);
        Assert.AreEqual(EmailTemplates.AccountKeysRotated("ana@example.com", _time.GetUtcNow().UtcDateTime).Subject, _sent[0].Subject);
    }

    [TestMethod]
    public async Task Afterwards_only_the_new_auth_key_works()
    {
        Assert.IsTrue((await RotateAsync(Rotation()))!.IsValid);
        var userManager = UserManagerFactory.Create(_context);

        async Task<bool> AcceptsAsync(byte[] key)
        {
            var accessor = Substitute.For<IAuthKeyAccessor>();
            accessor.AuthKey.Returns(key);
            var command = new TestStateChangingCommand();
            command.SetExecutingUser(TestCurrentUser.Create(_ana));
            var behavior = new CommandAuthKeyBehavior<TestStateChangingCommand, CommandResponse>(
                accessor, _context, Audit(_context), _email, userManager, _time);
            try
            {
                await behavior.Handle(command, () => Task.FromResult(CommandResponse.Ok()), CancellationToken.None);
                return true;
            }
            catch (AuthKeyException)
            {
                return false;
            }
        }

        Assert.IsTrue(await AcceptsAsync(_newAuthKey));
        Assert.IsFalse(await AcceptsAsync(_oldAuthKey));
    }

    [TestMethod]
    public async Task An_incomplete_own_key_list_is_a_conflict_and_changes_nothing()
    {
        var response = await RotateAsync(Rotation() with { OwnVaultKeys = [] });

        Assert.IsTrue(IsConflict(response));
        await AssertNothingChangedAsync();
    }

    [TestMethod]
    public async Task A_managed_vault_must_be_rotated_not_just_re_wrapped()
    {
        var dto = Rotation() with
        {
            VaultRotations = [],
            OwnVaultKeys =
            [
                .. Rotation().OwnVaultKeys,
                new RotatedOwnVaultKeyDto { VaultId = _managed.Id, KeyVersion = 1, EncryptedVaultKey = CryptoBlobFactory.WrappedKey() },
            ],
        };

        Assert.IsTrue(IsConflict(await RotateAsync(dto)));
        await AssertNothingChangedAsync();
    }

    [TestMethod]
    public async Task Vaults_left_out_of_the_pending_list_are_a_conflict()
    {
        Assert.IsTrue(IsConflict(await RotateAsync(Rotation() with { RotationPendingVaultIds = [] })));
        await AssertNothingChangedAsync();
    }

    [TestMethod]
    public async Task An_own_key_for_another_key_version_is_a_conflict()
    {
        var dto = Rotation() with
        {
            OwnVaultKeys = [new RotatedOwnVaultKeyDto { VaultId = _viewed.Id, KeyVersion = 2, EncryptedVaultKey = CryptoBlobFactory.WrappedKey() }],
        };

        Assert.IsTrue(IsConflict(await RotateAsync(dto)));
        await AssertNothingChangedAsync();
    }

    [TestMethod]
    public async Task A_stale_account_key_version_is_a_conflict()
    {
        Assert.IsTrue(IsConflict(await RotateAsync(Rotation() with { ExpectedAccountKeyVersion = 2 })));
        await AssertNothingChangedAsync();
    }

    [TestMethod]
    public async Task A_self_signature_for_the_old_version_or_by_another_key_is_rejected()
    {
        var dto = Rotation();
        var oldVersion = dto with { PublicKeySignature = Sign(_newSigningKey, SignedMessages.PublicKeys(_ana, 1, dto.PublicEncryptionKey, dto.PublicSigningKey)) };
        var otherKey = dto with { PublicKeySignature = Sign(_oldSigningKey, SignedMessages.PublicKeys(_ana, 2, dto.PublicEncryptionKey, dto.PublicSigningKey)) };

        foreach (var bad in new[] { oldVersion, otherKey })
        {
            var response = await RotateAsync(bad);
            Assert.IsFalse(response!.IsValid);
            Assert.IsTrue(response.Errors!.ContainsKey(nameof(AccountKeyRotationDto.PublicKeySignature)));
        }
        await AssertNothingChangedAsync();
    }

    [TestMethod]
    public async Task Grants_in_a_rotated_vault_must_be_signed_by_the_new_key()
    {
        var dto = Rotation() with
        {
            VaultRotations = [new AccountVaultRotationDto { VaultId = _managed.Id, Rotation = ManagedRotation(_oldSigningKey) }],
        };

        var response = await RotateAsync(dto);

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors!.ContainsKey(nameof(VaultRotationDto.Members)));
        await AssertNothingChangedAsync();
    }

    [TestMethod]
    public async Task A_rotated_vault_that_misses_an_item_is_a_conflict()
    {
        var rotation = ManagedRotation() with { Items = [] };

        var response = await RotateAsync(Rotation() with { VaultRotations = [new AccountVaultRotationDto { VaultId = _managed.Id, Rotation = rotation }] });

        Assert.IsTrue(IsConflict(response));
        await AssertNothingChangedAsync();
    }

    [TestMethod]
    public async Task Contacts_must_be_re_encrypted()
    {
        var command = new RotateAccountKeysCommand { Rotation = Rotation() with { EncryptedContacts = null! } };

        var result = await new RotateAccountKeysCommandValidator().ValidateAsync(command);

        CollectionAssert.AreEqual(new[] { "Rotation.EncryptedContacts" }, result.Errors.Select(e => e.PropertyName).ToArray());
    }

    [TestMethod]
    public async Task The_validator_refuses_weak_parameters_and_malformed_keys()
    {
        var validator = new RotateAccountKeysCommandValidator();

        Assert.IsTrue((await validator.ValidateAsync(new RotateAccountKeysCommand { Rotation = Rotation() })).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(new RotateAccountKeysCommand { Rotation = Rotation() with { KdfMemoryKiB = 18 * 1024 } })).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(new RotateAccountKeysCommand { Rotation = Rotation() with { NewAuthKey = new byte[16] } })).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(new RotateAccountKeysCommand { Rotation = Rotation() with { EncryptedAccountKey = CryptoBlobFactory.Create(48) } })).IsValid);
    }
}