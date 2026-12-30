using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using VanaCosmin.Family.Application.Authentication.Commands.UserLogin;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Authentication;

[TestClass]
public sealed class UserLoginAuditAndNewDeviceTests : IDisposable
{
    private const string Email = "ana@example.com";
    private const string Password = "a long and unique passphrase";
    private const string Firefox = "Mozilla/5.0 (Windows NT 10.0; rv:128.0) Gecko/20100101 Firefox/128.0";
    private const string Chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly TestTimeProvider _time = new();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly IRequestInfoService _requestInfo = Substitute.For<IRequestInfoService>();
    private ApplicationUser _user = null!;

    public UserLoginAuditAndNewDeviceTests()
    {
        _context = _factory.CreateContext();
        _userManager = UserManagerFactory.Create(_context);
        _requestInfo.IpAddress.Returns("203.0.113.7");
        _requestInfo.UserAgent.Returns(Firefox);
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private async Task CreateUserAsync()
    {
        _user = new ApplicationUser { Email = Email, UserName = Email, EmailConfirmed = true };
        await _userManager.CreateAsync(_user, Password);
    }

    private Task<CommandResponse<AuthenticationResultDto>> LoginAsync(
        string? deviceName = "Laptop", string password = Password, string userAgent = Firefox, string? deviceToken = null)
    {
        _requestInfo.UserAgent.Returns(userAgent);
        return new UserLoginCommandHandler(_userManager, new TokenService(TestConfigs.Jwt(), _time),
                new RefreshTokenService(TestConfigs.Jwt(), _requestInfo, _time), _context,
                new AuditService(_context, _requestInfo, Substitute.For<ICurrentUserService>(), _time), _email, _requestInfo, _time)
            .Handle(new UserLoginCommand { Email = Email, Password = password, DeviceName = deviceName, DeviceToken = deviceToken }, CancellationToken.None);
    }

    private static string DeviceToken(CommandResponse<AuthenticationResultDto> login) => login.Result!.DeviceToken!.Value;

    private Task<List<AuditLog>> AuditAsync() => _context.AuditLogs.AsNoTracking().OrderBy(a => a.Timestamp).ToListAsync();

    [TestMethod]
    public async Task A_successful_sign_in_is_audited_with_the_session()
    {
        await CreateUserAsync();

        await LoginAsync();

        var entry = (await AuditAsync()).Single();
        Assert.AreEqual(AuditAction.SignedIn, entry.Action);
        Assert.AreEqual(AuditTargetType.Session, entry.TargetType);
        Assert.AreEqual(_user.Id, entry.ActorUserId);
        Assert.AreEqual((await _context.RefreshTokens.SingleAsync()).SessionId, entry.TargetId);
        Assert.AreEqual(Firefox, entry.UserAgent);
        Assert.AreEqual("203.0.113.7", entry.IpAddress);
    }

    [TestMethod]
    public async Task A_wrong_password_is_audited_for_the_account()
    {
        await CreateUserAsync();

        var response = await LoginAsync(password: "wrong password");

        Assert.IsFalse(response.IsValid);
        var entry = (await AuditAsync()).Single();
        Assert.AreEqual(AuditAction.SignInFailed, entry.Action);
        Assert.AreEqual(AuditTargetType.User, entry.TargetType);
        Assert.AreEqual(_user.Id, entry.TargetId);
        Assert.AreEqual(_user.Id, entry.ActorUserId);
    }

    [TestMethod]
    public async Task An_unknown_email_is_not_audited()
    {
        await LoginAsync();

        Assert.IsEmpty(await AuditAsync());
    }

    [TestMethod]
    public async Task The_failure_that_locks_the_account_is_audited_as_a_lockout()
    {
        await CreateUserAsync();
        for (var attempt = 1; attempt <= 5; attempt++)
            await LoginAsync(password: "wrong password");

        var audit = await AuditAsync();

        Assert.AreEqual(5, audit.Count(a => a.Action == AuditAction.SignInFailed));
        Assert.AreEqual(1, audit.Count(a => a.Action == AuditAction.AccountLockedOut));

        await LoginAsync(password: "wrong password");
        Assert.HasCount(6, await AuditAsync(), "attempts while locked out are rejected without more audit rows");
    }

    [TestMethod]
    public async Task The_first_sign_in_of_an_account_sends_no_new_device_email()
    {
        await CreateUserAsync();

        await LoginAsync();

        _email.DidNotReceive().Enqueue(Arg.Any<EmailMessage>());
        CollectionAssert.DoesNotContain((await AuditAsync()).Select(a => a.Action).ToList(), AuditAction.NewDeviceLogin);
    }

    [TestMethod]
    public async Task Signing_in_again_from_the_same_device_sends_no_email()
    {
        await CreateUserAsync();
        var first = await LoginAsync();

        var second = await LoginAsync(deviceToken: DeviceToken(first));

        Assert.AreEqual(DeviceToken(first), DeviceToken(second));
        _email.DidNotReceive().Enqueue(Arg.Any<EmailMessage>());
    }

    [TestMethod]
    public async Task A_browser_update_on_the_same_device_is_not_a_new_device()
    {
        await CreateUserAsync();
        var first = await LoginAsync();

        await LoginAsync(userAgent: Firefox.Replace("128.0", "129.0"), deviceToken: DeviceToken(first));

        _email.DidNotReceive().Enqueue(Arg.Any<EmailMessage>());
    }

    [TestMethod]
    public async Task An_unknown_browser_sends_one_email_and_one_audit_entry_and_only_once()
    {
        await CreateUserAsync();
        await LoginAsync("Laptop");

        var phone = await LoginAsync("Phone");
        await LoginAsync("Phone", deviceToken: DeviceToken(phone));

        var expected = EmailTemplates.NewDeviceSignIn(Email, "Phone", "203.0.113.7", _time.GetUtcNow().UtcDateTime);
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == Email && m.Subject == expected.Subject && m.TextBody.Contains("Phone")));
        Assert.AreEqual(1, (await AuditAsync()).Count(a => a.Action == AuditAction.NewDeviceLogin));
    }

    [TestMethod]
    [DataRow(null)]
    [DataRow("not-a-code")]
    [DataRow("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")]
    public async Task The_same_name_and_browser_without_a_known_code_is_a_new_device(string? deviceToken)
    {
        await CreateUserAsync();
        await LoginAsync("Laptop");

        await LoginAsync("Laptop", deviceToken: deviceToken);

        _email.Received(1).Enqueue(Arg.Any<EmailMessage>());
    }

    [TestMethod]
    public async Task Only_a_hash_of_the_device_code_is_stored()
    {
        await CreateUserAsync();

        var login = await LoginAsync();

        var stored = (await _context.RefreshTokens.SingleAsync()).DeviceHash;
        CollectionAssert.AreEqual(KnownDevices.Hash(DeviceToken(login), _user.Id), stored);
        CollectionAssert.AreNotEqual(RefreshTokenService.Decode(DeviceToken(login)), stored);
        Assert.AreEqual(_time.Now.UtcDateTime.AddDays(120), login.Result!.DeviceToken!.ExpiresAt);
    }

    [TestMethod]
    public async Task Without_a_device_name_the_email_names_the_browser_and_system()
    {
        await CreateUserAsync();
        await LoginAsync(deviceName: null);

        await LoginAsync(deviceName: null, userAgent: Chrome);

        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.TextBody.Contains("Chrome on Windows")));
    }
}