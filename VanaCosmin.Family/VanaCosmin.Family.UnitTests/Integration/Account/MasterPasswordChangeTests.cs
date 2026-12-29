using Microsoft.EntityFrameworkCore;
using NSubstitute;
using VanaCosmin.Family.Application.Account;
using VanaCosmin.Family.Application.Account.Commands.ChangeMasterPassword;
using VanaCosmin.Family.Application.Account.Commands.UpgradeKdf;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Account;

[TestClass]
public sealed class MasterPasswordChangeTests : IDisposable
{
    private const int MiB = 1024;

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly List<EmailMessage> _sent = [];
    private readonly Guid _ana;

    public MasterPasswordChangeTests()
    {
        _context = _factory.CreateContext();
        _ana = _context.AddUser("ana@example.com");
        _context.AddUserKeys(_ana);
        _email.When(e => e.Enqueue(Arg.Any<EmailMessage>())).Do(call => _sent.Add(call.Arg<EmailMessage>()));
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private static MasterPasswordWrapDto Wrap(int memoryMiB = 64, int iterations = 3, int expectedVersion = 1) => new()
    {
        NewSalt = System.Security.Cryptography.RandomNumberGenerator.GetBytes(16),
        KdfMemoryKiB = memoryMiB * MiB,
        KdfIterations = iterations,
        EncryptedAccountKey = CryptoBlobFactory.WrappedKey(),
        ExpectedMasterPasswordVersion = expectedVersion,
    };

    private AuditService Audit(ApplicationDbContext context) =>
        new(context, Substitute.For<IRequestInfoService>(), Substitute.For<ICurrentUserService>(), _time);

    private T As<T>(T request) where T : class
    {
        ((dynamic)request).SetExecutingUser(TestCurrentUser.Create(_ana));
        return request;
    }

    private Task<CommandResponse<MasterPasswordVersionDto>?> ChangeAsync(MasterPasswordWrapDto wrap, ApplicationDbContext? context = null)
    {
        context ??= _context;
        return new ChangeMasterPasswordCommandHandler(context, Audit(context), _email, TestServerKey.Protector, _time)
            .Handle(As(new ChangeMasterPasswordCommand { Wrap = wrap }), CancellationToken.None);
    }

    private Task<CommandResponse<MasterPasswordVersionDto>?> UpgradeAsync(MasterPasswordWrapDto wrap) =>
        new UpgradeKdfCommandHandler(_context, Audit(_context), TestServerKey.Protector, _time)
            .Handle(As(new UpgradeKdfCommand { Wrap = wrap }), CancellationToken.None);

    private async Task<UserKeys> KeysAsync()
    {
        await using var fresh = _factory.CreateContext();
        return await fresh.UserKeys.AsNoTracking().SingleAsync(k => k.UserId == _ana);
    }

    private async Task<AuditAction[]> AuditedAsync()
    {
        await using var fresh = _factory.CreateContext();
        return await fresh.AuditLogs.Select(a => a.Action).ToArrayAsync();
    }

    [TestMethod]
    public void The_change_needs_step_up_and_both_need_the_auth_key()
    {
        Assert.IsTrue(typeof(ChangeMasterPasswordCommand).IsDefined(typeof(RequiresStepUpAttribute), inherit: true));
        Assert.IsFalse(typeof(UpgradeKdfCommand).IsDefined(typeof(RequiresStepUpAttribute), inherit: true));
        Assert.IsTrue(typeof(IRequiresAuthKey).IsAssignableFrom(typeof(ChangeMasterPasswordCommand)));
        Assert.IsTrue(typeof(IRequiresAuthKey).IsAssignableFrom(typeof(UpgradeKdfCommand)));
        Assert.IsFalse(typeof(ChangeMasterPasswordCommand).IsDefined(typeof(AuthKeyExemptAttribute), inherit: true));
        Assert.IsFalse(typeof(UpgradeKdfCommand).IsDefined(typeof(AuthKeyExemptAttribute), inherit: true));
    }

    [TestMethod]
    public async Task Changing_replaces_only_the_wrap_and_bumps_the_version()
    {
        var before = await KeysAsync();
        var wrap = Wrap(memoryMiB: 128);

        var response = await ChangeAsync(wrap);

        Assert.IsTrue(response!.IsValid);
        Assert.AreEqual(2, response.Result!.MasterPasswordVersion);
        var after = await KeysAsync();
        CollectionAssert.AreEqual(wrap.NewSalt, after.KdfSalt);
        CollectionAssert.AreEqual(wrap.EncryptedAccountKey, TestServerKey.Unprotect(_ana, after.EncryptedAccountKey));
        Assert.AreEqual(128 * MiB, after.KdfMemoryKiB);
        Assert.AreEqual(2, after.MasterPasswordVersion);
        Assert.AreEqual(before.AccountKeyVersion, after.AccountKeyVersion, "AK did not change");
        CollectionAssert.AreEqual(before.AccountKeyAuthHash, after.AccountKeyAuthHash, "AuthK did not change");
        CollectionAssert.AreEqual(before.EncryptedPrivateEncryptionKey, after.EncryptedPrivateEncryptionKey);
        CollectionAssert.AreEqual(before.PublicEncryptionKey, after.PublicEncryptionKey);
    }

    [TestMethod]
    public async Task Changing_is_audited_and_emailed()
    {
        await ChangeAsync(Wrap());

        CollectionAssert.AreEqual(new[] { AuditAction.MasterPasswordChanged }, await AuditedAsync());
        Assert.HasCount(1, _sent);
        Assert.AreEqual("ana@example.com", _sent[0].To);
    }

    [TestMethod]
    public async Task A_stale_version_is_a_conflict()
    {
        Assert.IsTrue((await ChangeAsync(Wrap()))!.IsValid);
        _sent.Clear();

        var response = await ChangeAsync(Wrap(expectedVersion: 1));

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors.ContainsKey(AccountErrors.ConflictKey));
        Assert.AreEqual(2, (await KeysAsync()).MasterPasswordVersion);
        Assert.IsEmpty(_sent);
    }

    [TestMethod]
    public async Task Another_device_changing_during_the_request_is_a_conflict()
    {
        var theirs = CryptoBlobFactory.WrappedKey();
        await using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            var keys = other.UserKeys.Single(k => k.UserId == _ana);
            keys.EncryptedAccountKey = theirs;
            keys.MasterPasswordVersion = 2;
            other.SaveChanges();
        });

        var response = await ChangeAsync(Wrap(), racing);

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors.ContainsKey(AccountErrors.ConflictKey));
        CollectionAssert.AreEqual(theirs, (await KeysAsync()).EncryptedAccountKey);
        Assert.IsEmpty(_sent);
    }

    [TestMethod]
    [DataRow(18, 3, DisplayName = "below 19 MiB")]
    [DataRow(513, 3, DisplayName = "above 512 MiB")]
    [DataRow(64, 1, DisplayName = "one pass")]
    [DataRow(64, 11, DisplayName = "eleven passes")]
    public async Task Parameters_outside_the_range_are_rejected(int memoryMiB, int iterations)
    {
        var result = await new ChangeMasterPasswordCommandValidator().ValidateAsync(new ChangeMasterPasswordCommand { Wrap = Wrap(memoryMiB, iterations) });
        var upgrade = await new UpgradeKdfCommandValidator().ValidateAsync(new UpgradeKdfCommand { Wrap = Wrap(memoryMiB, iterations) });

        Assert.IsFalse(result.IsValid);
        Assert.IsFalse(upgrade.IsValid);
    }

    [TestMethod]
    public async Task Malformed_salt_or_wrap_is_rejected()
    {
        var validator = new ChangeMasterPasswordCommandValidator();

        var shortSalt = await validator.ValidateAsync(new ChangeMasterPasswordCommand { Wrap = Wrap() with { NewSalt = new byte[15] } });
        var badBlob = await validator.ValidateAsync(new ChangeMasterPasswordCommand { Wrap = Wrap() with { EncryptedAccountKey = CryptoBlobFactory.Create(48) } });
        var good = await validator.ValidateAsync(new ChangeMasterPasswordCommand { Wrap = Wrap(19, 2) });

        Assert.IsFalse(shortSalt.IsValid);
        Assert.IsFalse(badBlob.IsValid);
        Assert.IsTrue(good.IsValid);
    }

    [TestMethod]
    public async Task An_upgrade_with_stronger_parameters_is_stored_and_audited_without_email()
    {
        var response = await UpgradeAsync(Wrap(memoryMiB: 128));

        Assert.IsTrue(response!.IsValid);
        var after = await KeysAsync();
        Assert.AreEqual(128 * MiB, after.KdfMemoryKiB);
        Assert.AreEqual(2, after.MasterPasswordVersion);
        CollectionAssert.AreEqual(new[] { AuditAction.KdfUpgraded }, await AuditedAsync());
        Assert.IsEmpty(_sent);
    }

    [TestMethod]
    [DataRow(64, 3, DisplayName = "the same")]
    [DataRow(32, 3, DisplayName = "less memory")]
    [DataRow(128, 2, DisplayName = "more memory, fewer passes")]
    public async Task An_upgrade_that_is_not_stronger_is_rejected(int memoryMiB, int iterations)
    {
        var before = await KeysAsync();

        var response = await UpgradeAsync(Wrap(memoryMiB, iterations));

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors.ContainsKey(nameof(MasterPasswordWrapDto.KdfMemoryKiB)));
        CollectionAssert.AreEqual(before.EncryptedAccountKey, (await KeysAsync()).EncryptedAccountKey);
        Assert.IsEmpty(await AuditedAsync());
    }

    [TestMethod]
    public async Task An_upgrade_from_a_stale_version_is_a_conflict()
    {
        var response = await UpgradeAsync(Wrap(memoryMiB: 128, expectedVersion: 7));

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors.ContainsKey(AccountErrors.ConflictKey));
    }
}