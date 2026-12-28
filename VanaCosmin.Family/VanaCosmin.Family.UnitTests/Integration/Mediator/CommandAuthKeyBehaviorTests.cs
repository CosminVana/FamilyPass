using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Mediator.RequestBehaviors;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Mediator;

[TestClass]
public sealed class CommandAuthKeyBehaviorTests : IDisposable
{
    private const string Email = "ana@example.com";

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly TestTimeProvider _time = new();
    private readonly IAuthKeyAccessor _accessor = Substitute.For<IAuthKeyAccessor>();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly byte[] _authKey = RandomNumberGenerator.GetBytes(32);
    private readonly Guid _userId = Guid.NewGuid();
    private bool _nextCalled;

    public CommandAuthKeyBehaviorTests()
    {
        _context = _factory.CreateContext();
        _userManager = UserManagerFactory.Create(_context);
        _userManager.CreateAsync(new ApplicationUser { Id = _userId, Email = Email, UserName = Email, EmailConfirmed = true }).GetAwaiter().GetResult();
        _context.UserKeys.Add(new UserKeys
        {
            UserId = _userId,
            KdfSalt = new byte[16],
            KdfMemoryKiB = 64 * 1024,
            KdfIterations = 3,
            EncryptedAccountKey = CryptoBlobFactory.WrappedKey(),
            AccountKeyAuthHash = SHA256.HashData(_authKey),
            PublicEncryptionKey = new byte[32],
            PublicSigningKey = new byte[32],
            PublicKeySignature = new byte[64],
            EncryptedPrivateEncryptionKey = CryptoBlobFactory.WrappedKey(),
            EncryptedPrivateSigningKey = CryptoBlobFactory.WrappedKey(),
        });
        _context.SaveChanges();
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private Task<CommandResponse> RunAsync<TCommand>(TCommand command, byte[]? sentKey, bool signedIn = true)
        where TCommand : BaseCommand<CommandResponse>
    {
        _accessor.AuthKey.Returns(sentKey);
        if (signedIn)
            command.SetExecutingUser(TestCurrentUser.Create(_userId));
        var behavior = new CommandAuthKeyBehavior<TCommand, CommandResponse>(_accessor, _context,
            new AuditService(_context, Substitute.For<IRequestInfoService>(), Substitute.For<ICurrentUserService>(), _time),
            _email, _userManager, _time);

        return behavior.Handle(command, () =>
        {
            _nextCalled = true;
            return Task.FromResult(CommandResponse.Ok());
        }, CancellationToken.None);
    }

    private Task<CommandResponse> ProtectedAsync(byte[]? sentKey) => RunAsync(new TestStateChangingCommand(), sentKey);

    private Task<List<AuditLog>> AuditAsync() => _context.AuditLogs.AsNoTracking().OrderBy(a => a.Timestamp).ToListAsync();

    private async Task AssertRefusedAsync(byte[]? sentKey, string reason)
    {
        await Assert.ThrowsAsync<AuthKeyException>(() => ProtectedAsync(sentKey));

        Assert.IsFalse(_nextCalled, "the command must not run");
        var entry = (await AuditAsync()).Single();
        Assert.AreEqual(AuditAction.AuthKeyFailed, entry.Action);
        Assert.AreEqual(_userId, entry.ActorUserId);
        Assert.AreEqual(_userId, entry.TargetId);
        StringAssert.Contains(entry.Details, $"\"reason\":\"{reason}\"");
        StringAssert.Contains(entry.Details, "\"commandName\":\"TestStateChangingCommand\"");
        StringAssert.Contains(entry.Details, "\"emailSent\":true");
        var expected = EmailTemplates.FailedAuthKeyCheck(Email, _time.GetUtcNow().UtcDateTime);
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == Email && m.Subject == expected.Subject));
        await _email.Received(1).SendQueuedAsync(Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task The_correct_key_lets_the_command_through_silently()
    {
        var response = await ProtectedAsync(_authKey);

        Assert.IsTrue(_nextCalled);
        Assert.IsTrue(response.IsValid);
        Assert.IsEmpty(await AuditAsync());
        _email.DidNotReceiveWithAnyArgs().Enqueue(default!);
    }

    [TestMethod]
    public Task A_missing_key_is_refused_audited_and_emailed() => AssertRefusedAsync(null, "Missing");

    [TestMethod]
    public Task A_wrong_key_is_refused_audited_and_emailed() => AssertRefusedAsync(RandomNumberGenerator.GetBytes(32), "Invalid");

    [TestMethod]
    public Task A_key_that_differs_in_one_bit_is_refused()
    {
        var almost = (byte[])_authKey.Clone();
        almost[31] ^= 1;

        return AssertRefusedAsync(almost, "Invalid");
    }

    [TestMethod]
    public async Task At_most_one_email_per_hour_but_every_failure_is_audited()
    {
        for (var attempt = 1; attempt <= 3; attempt++)
        {
            await Assert.ThrowsAsync<AuthKeyException>(() => ProtectedAsync(null));
            _time.Advance(TimeSpan.FromMinutes(10));
        }

        var audit = await AuditAsync();
        Assert.HasCount(3, audit);
        _email.Received(1).Enqueue(Arg.Any<EmailMessage>());
        CollectionAssert.AreEqual(new[] { true, false, false }, audit.Select(a => a.Details!.Contains("\"emailSent\":true")).ToArray());
    }

    [TestMethod]
    public async Task An_hour_after_the_last_email_the_next_failure_sends_another()
    {
        await Assert.ThrowsAsync<AuthKeyException>(() => ProtectedAsync(null));
        _time.Advance(CommandAuthKeyBehavior<TestStateChangingCommand, CommandResponse>.EmailThrottle + TimeSpan.FromSeconds(1));

        await Assert.ThrowsAsync<AuthKeyException>(() => ProtectedAsync(null));

        _email.Received(2).Enqueue(Arg.Any<EmailMessage>());
    }

    [TestMethod]
    public async Task Another_users_failures_do_not_use_up_the_throttle()
    {
        _context.AuditLogs.Add(new AuditLog
        {
            Id = Guid.NewGuid(),
            ActorUserId = Guid.NewGuid(),
            Action = AuditAction.AuthKeyFailed,
            Timestamp = _time.GetUtcNow().UtcDateTime,
            Details = "{\"commandName\":\"X\",\"reason\":\"Missing\",\"emailSent\":true}",
        });
        await _context.SaveChangesAsync();

        await Assert.ThrowsAsync<AuthKeyException>(() => ProtectedAsync(null));

        _email.Received(1).Enqueue(Arg.Any<EmailMessage>());
    }

    [TestMethod]
    public async Task Exempt_commands_skip_the_check_even_without_a_key_or_a_user()
    {
        var response = await RunAsync(new TestExemptCommand(), null, signedIn: false);

        Assert.IsTrue(_nextCalled);
        Assert.IsTrue(response.IsValid);
        Assert.IsEmpty(await AuditAsync());
    }

    [TestMethod]
    public async Task A_command_without_a_signed_in_user_is_unauthorized()
    {
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => RunAsync(new TestStateChangingCommand(), _authKey, signedIn: false));

        Assert.IsFalse(_nextCalled);
    }

    [TestMethod]
    public async Task A_user_without_keys_cannot_prove_anything()
    {
        _context.UserKeys.RemoveRange(_context.UserKeys);
        await _context.SaveChangesAsync();

        await Assert.ThrowsAsync<AuthKeyException>(() => ProtectedAsync(_authKey));
    }
}