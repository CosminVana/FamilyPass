using Microsoft.EntityFrameworkCore;
using NSubstitute;
using VanaCosmin.Family.Application.Account;
using VanaCosmin.Family.Application.Account.Commands.ReportActivity;
using VanaCosmin.Family.Application.Account.Commands.UpdateContacts;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Queries.GetAccountKeys;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Account;

[TestClass]
public sealed class ContactsAndActivityTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly Guid _ana;
    private readonly Guid _bob;

    public ContactsAndActivityTests()
    {
        _context = _factory.CreateContext();
        _ana = _context.AddUser("ana@example.com");
        _bob = _context.AddUser("bob@example.com");
        _context.AddUserKeys(_ana);
        _context.AddUserKeys(_bob);
        _context.ChangeTracker.Clear();
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private async Task<AccountKeysDto> KeysAsync(Guid user, ApplicationDbContext? context = null)
    {
        var query = new GetAccountKeysQuery();
        query.SetExecutingUser(TestCurrentUser.Create(user));
        return (await new GetAccountKeysQueryHandler(context ?? _context, TestServerKey.Protector).Handle(query, CancellationToken.None))!;
    }

    private static async Task<CommandResponse<ContactsDto>> SaveAsync(ApplicationDbContext context, Guid user, byte[] blob, byte[] rowVersion)
    {
        var command = new UpdateContactsCommand { Contacts = new ContactsWriteDto { EncryptedContacts = blob, ExpectedRowVersion = rowVersion } };
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return await new UpdateContactsCommandHandler(context).Handle(command, CancellationToken.None);
    }

    [TestMethod]
    public async Task Keys_start_without_contacts_and_carry_the_row_version()
    {
        var keys = await KeysAsync(_ana);

        Assert.IsNull(keys.EncryptedContacts);
        Assert.HasCount(8, keys.RowVersion);
    }

    [TestMethod]
    public async Task Saving_stores_the_blob_and_returns_the_new_row_version()
    {
        var before = await KeysAsync(_ana);
        var blob = CryptoBlobFactory.Create(512);

        var response = await SaveAsync(_context, _ana, blob, before.RowVersion);

        Assert.IsTrue(response.IsValid);
        CollectionAssert.AreEqual(blob, response.Result!.EncryptedContacts);
        CollectionAssert.AreNotEqual(before.RowVersion, response.Result.RowVersion);
        _context.ChangeTracker.Clear();
        var after = await KeysAsync(_ana);
        CollectionAssert.AreEqual(blob, after.EncryptedContacts);
        CollectionAssert.AreEqual(response.Result.RowVersion, after.RowVersion);
        Assert.IsNull((await KeysAsync(_bob)).EncryptedContacts, "another user's row is untouched");
    }

    [TestMethod]
    public async Task Saving_keeps_every_other_key_column_and_the_update_date()
    {
        var stored = await _context.UserKeys.AsNoTracking().SingleAsync(k => k.UserId == _ana);

        await SaveAsync(_context, _ana, CryptoBlobFactory.Create(64), stored.RowVersion);

        _context.ChangeTracker.Clear();
        var after = await _context.UserKeys.AsNoTracking().SingleAsync(k => k.UserId == _ana);
        CollectionAssert.AreEqual(stored.EncryptedAccountKey, after.EncryptedAccountKey);
        CollectionAssert.AreEqual(stored.AccountKeyAuthHash, after.AccountKeyAuthHash);
        CollectionAssert.AreEqual(stored.PublicSigningKey, after.PublicSigningKey);
        Assert.AreEqual(stored.UpdatedAt, after.UpdatedAt);
    }

    [TestMethod]
    public async Task A_stale_row_version_is_a_conflict_with_the_current_blob()
    {
        var start = await KeysAsync(_ana);
        var first = CryptoBlobFactory.Create(64);
        var saved = await SaveAsync(_context, _ana, first, start.RowVersion);
        _context.ChangeTracker.Clear();

        var response = await SaveAsync(_context, _ana, CryptoBlobFactory.Create(64), start.RowVersion);

        Assert.IsFalse(response.IsValid);
        Assert.IsTrue(response.Errors.ContainsKey(AccountErrors.ConflictKey));
        CollectionAssert.AreEqual(first, response.Result!.EncryptedContacts);
        CollectionAssert.AreEqual(saved.Result!.RowVersion, response.Result.RowVersion);
        _context.ChangeTracker.Clear();
        CollectionAssert.AreEqual(first, (await KeysAsync(_ana)).EncryptedContacts, "nothing was overwritten");
    }

    [TestMethod]
    public async Task Another_device_saving_during_the_request_is_a_conflict()
    {
        var start = await KeysAsync(_ana);
        var theirs = CryptoBlobFactory.Create(64);
        await using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            var keys = other.UserKeys.Single(k => k.UserId == _ana);
            keys.EncryptedContacts = theirs;
            other.SaveChanges();
        });

        var response = await SaveAsync(racing, _ana, CryptoBlobFactory.Create(64), start.RowVersion);

        Assert.IsFalse(response.IsValid);
        Assert.IsTrue(response.Errors.ContainsKey(AccountErrors.ConflictKey));
        CollectionAssert.AreEqual(theirs, response.Result!.EncryptedContacts);
        CollectionAssert.AreEqual(theirs, (await KeysAsync(_ana, _factory.CreateContext())).EncryptedContacts);
    }

    [TestMethod]
    public async Task A_fingerprint_mismatch_is_audited_as_the_caller_about_the_other_user()
    {
        var requestInfo = Substitute.For<IRequestInfoService>();
        requestInfo.IpAddress.Returns("203.0.113.9");
        var command = new ReportActivityCommand { Action = ReportActivityCommand.FingerprintMismatch, TargetUserId = _bob };
        command.SetExecutingUser(TestCurrentUser.Create(_ana));

        var response = await new ReportActivityCommandHandler(_context,
            new AuditService(_context, requestInfo, Substitute.For<ICurrentUserService>(), _time),
            Substitute.For<IEmailService>(), _time).Handle(command, CancellationToken.None);

        Assert.IsTrue(response.IsValid);
        var entry = await _context.AuditLogs.AsNoTracking().SingleAsync();
        Assert.AreEqual(AuditAction.FingerprintMismatch, entry.Action);
        Assert.AreEqual(_ana, entry.ActorUserId);
        Assert.AreEqual(AuditTargetType.User, entry.TargetType);
        Assert.AreEqual(_bob, entry.TargetId);
        Assert.AreEqual("203.0.113.9", entry.IpAddress);
        Assert.IsNull(entry.Details);
    }

    [TestMethod]
    public async Task An_export_is_audited_with_counts_only_and_emailed()
    {
        var email = Substitute.For<IEmailService>();
        var command = new ReportActivityCommand { Action = ReportActivityCommand.Export, Format = "encryptedJson", Count = 42, VaultCount = 2 };
        command.SetExecutingUser(TestCurrentUser.Create(_ana));

        var response = await new ReportActivityCommandHandler(_context,
            new AuditService(_context, Substitute.For<IRequestInfoService>(), Substitute.For<ICurrentUserService>(), _time),
            email, _time).Handle(command, CancellationToken.None);

        Assert.IsTrue(response.IsValid);
        var entry = await _context.AuditLogs.AsNoTracking().SingleAsync();
        Assert.AreEqual(AuditAction.ItemsExported, entry.Action);
        Assert.AreEqual(_ana, entry.ActorUserId);
        Assert.AreEqual(_ana, entry.TargetId);
        Assert.AreEqual("{\"format\":\"encryptedJson\",\"itemCount\":42,\"vaultCount\":2}", entry.Details);
        email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.Subject.EndsWith("Items were exported from your account") && m.TextBody.Contains("42")));
    }
}