using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using NSubstitute;
using System.Security.Claims;
using VanaCosmin.Family.Application.Authentication.Commands.ChangePassword;
using VanaCosmin.Family.Application.Authentication.Commands.ForgotPassword;
using VanaCosmin.Family.Application.Authentication.Commands.ResetPassword;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Authentication;

[TestClass]
public sealed class LoginPasswordChangeAndResetTests : IDisposable
{
    private const string Email = "ana@example.com";
    private const string Password = "a long and unique passphrase";
    private const string NewPassword = "another long and unique passphrase";

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly TestTimeProvider _time = new();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly IRequestInfoService _requestInfo = Substitute.For<IRequestInfoService>();
    private readonly MemoryCache _cache = new(new MemoryCacheOptions());
    private readonly FrontendConfig _frontend = new() { BaseUrl = "https://app.example.test" };
    private ApplicationUser _user = null!;

    public LoginPasswordChangeAndResetTests()
    {
        _context = _factory.CreateContext();
        _userManager = UserManagerFactory.Create(_context);
    }

    public void Dispose()
    {
        _cache.Dispose();
        _context.Dispose();
        _factory.Dispose();
    }

    private async Task CreateUserAsync(bool emailConfirmed = true)
    {
        _user = new ApplicationUser { Email = Email, UserName = Email, EmailConfirmed = emailConfirmed };
        var result = await _userManager.CreateAsync(_user, Password);
        Assert.IsTrue(result.Succeeded);
    }

    private async Task<Guid> AddSessionAsync(byte[]? deviceHash = null)
    {
        var (_, token) = new RefreshTokenService(TestConfigs.Jwt(), _requestInfo, _time).Start(_user, "Laptop", deviceHash);
        _context.RefreshTokens.Add(token);
        await _context.SaveChangesAsync();
        return token.SessionId;
    }

    private SessionValidator Sessions() => new(_context, _cache, _time);

    private AuditService Audit() => new(_context, _requestInfo, Substitute.For<ICurrentUserService>(), _time);

    private Task<CommandResponse> ChangeAsync(string current, string next, Guid? sessionId)
    {
        Claim[] claims = sessionId is null ? [] : [new Claim(TokenService.SessionIdClaimType, sessionId.Value.ToString())];
        var command = new ChangePasswordCommand { CurrentPassword = current, NewPassword = next };
        command.SetExecutingUser(TestCurrentUser.Create(_user.Id, Email, claims));
        return new ChangePasswordCommandHandler(_userManager, _context, Audit(), _email, Sessions(), _time).Handle(command, CancellationToken.None);
    }

    private Task<CommandResponse> ForgotAsync(string email) =>
        new ForgotPasswordCommandHandler(_userManager, _email, _frontend)
            .Handle(new ForgotPasswordCommand { Email = email }, CancellationToken.None);

    private Task<CommandResponse> ResetAsync(string token, string password = NewPassword, Guid? userId = null) =>
        new ResetPasswordCommandHandler(_userManager, _context, Audit(), _email, Sessions(), _time)
            .Handle(new ResetPasswordCommand { UserId = userId ?? _user.Id, Token = token, NewPassword = password }, CancellationToken.None);

    private async Task<string> ResetTokenAsync() => await _userManager.GeneratePasswordResetTokenAsync(_user);

    private async Task<List<RefreshToken>> TokensAsync() =>
        await _context.RefreshTokens.AsNoTracking().ToListAsync();

    private Task<ApplicationUser> ReloadUserAsync() => _context.Users.AsNoTracking().SingleAsync(u => u.Id == _user.Id);

    [TestMethod]
    public async Task Change_with_a_wrong_current_password_fails_and_counts_toward_lockout()
    {
        await CreateUserAsync();

        var response = await ChangeAsync("not the password", NewPassword, null);

        Assert.IsFalse(response.IsValid);
        Assert.IsTrue(response.Errors!.ContainsKey(nameof(ChangePasswordCommand.CurrentPassword)));
        Assert.AreEqual(1, (await ReloadUserAsync()).AccessFailedCount);
        Assert.IsTrue(await _userManager.CheckPasswordAsync(_user, Password));
    }

    [TestMethod]
    public async Task Repeated_wrong_current_passwords_lock_the_account()
    {
        await CreateUserAsync();

        CommandResponse response = null!;
        for (var i = 0; i < IdentityPolicy.MaxFailedAccessAttempts; i++)
            response = await ChangeAsync("not the password", NewPassword, null);

        Assert.IsTrue(response.Errors!.ContainsKey(ChangePasswordCommandHandler.LockedOutKey));
        Assert.AreEqual(ChangePasswordCommandHandler.LockedOut, response.Errors![ChangePasswordCommandHandler.LockedOutKey].Single());
        Assert.IsTrue(await _userManager.IsLockedOutAsync(_user));
    }

    [TestMethod]
    public async Task Change_that_breaks_the_password_policy_fails_on_the_new_password()
    {
        await CreateUserAsync();

        var response = await ChangeAsync(Password, "short", null);

        Assert.IsFalse(response.IsValid);
        Assert.IsTrue(response.Errors!.ContainsKey(nameof(ChangePasswordCommand.NewPassword)));
        Assert.IsTrue(await _userManager.CheckPasswordAsync(_user, Password));
        Assert.IsEmpty(await _context.AuditLogs.ToListAsync());
    }

    [TestMethod]
    public async Task Change_sets_the_new_password_and_a_new_security_stamp()
    {
        await CreateUserAsync();
        var oldStamp = _user.SecurityStamp;

        var response = await ChangeAsync(Password, NewPassword, null);

        Assert.IsTrue(response.IsValid);
        var user = await ReloadUserAsync();
        Assert.IsTrue(await _userManager.CheckPasswordAsync(user, NewPassword));
        Assert.IsFalse(await _userManager.CheckPasswordAsync(user, Password));
        Assert.AreNotEqual(oldStamp, user.SecurityStamp);
    }

    [TestMethod]
    public async Task Change_revokes_other_sessions_and_keeps_the_current_one_usable()
    {
        await CreateUserAsync();
        var current = await AddSessionAsync();
        var other = await AddSessionAsync();

        var response = await ChangeAsync(Password, NewPassword, current);

        Assert.IsTrue(response.IsValid);
        var user = await ReloadUserAsync();
        var tokens = await TokensAsync();
        var currentToken = tokens.Single(t => t.SessionId == current);
        Assert.IsNull(currentToken.RevokedAt);
        Assert.AreEqual(user.SecurityStamp, currentToken.SecurityStamp, "the kept session must survive the stamp change");
        Assert.AreEqual(_time.GetUtcNow().UtcDateTime, tokens.Single(t => t.SessionId == other).RevokedAt);
    }

    [TestMethod]
    public async Task Change_audits_and_emails_the_user()
    {
        await CreateUserAsync();
        var current = await AddSessionAsync();
        await AddSessionAsync();

        await ChangeAsync(Password, NewPassword, current);

        var entry = await _context.AuditLogs.SingleAsync();
        Assert.AreEqual(AuditAction.LoginPasswordChanged, entry.Action);
        Assert.AreEqual(AuditTargetType.User, entry.TargetType);
        Assert.AreEqual(_user.Id, entry.ActorUserId);
        StringAssert.Contains(entry.Details, "\"sessionsRevoked\":1", StringComparison.OrdinalIgnoreCase);
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == Email && m.Subject.Contains("login password was changed")));
    }

    [TestMethod]
    public async Task Change_without_a_session_claim_revokes_every_session()
    {
        await CreateUserAsync();
        await AddSessionAsync();

        await ChangeAsync(Password, NewPassword, null);

        Assert.IsTrue((await TokensAsync()).All(t => t.RevokedAt is not null));
    }

    [TestMethod]
    public async Task Forgot_for_a_confirmed_account_emails_a_reset_link()
    {
        await CreateUserAsync();

        var response = await ForgotAsync(Email);

        Assert.IsTrue(response.IsValid);
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m =>
            m.To == Email && m.TextBody.Contains("https://app.example.test/reset-password#userId=" + _user.Id + "&token=")));
    }

    [TestMethod]
    public async Task Change_forgets_the_other_devices_and_keeps_this_one()
    {
        await CreateUserAsync();
        var current = await AddSessionAsync([1]);
        await AddSessionAsync([1]);
        await AddSessionAsync([2]);

        await ChangeAsync(Password, NewPassword, current);

        var tokens = await TokensAsync();
        Assert.AreEqual(2, tokens.Count(t => t.DeviceHash is not null));
        Assert.IsNotNull(tokens.Single(t => t.SessionId == current).DeviceHash);
    }

    [TestMethod]
    public async Task Reset_forgets_every_device()
    {
        await CreateUserAsync();
        await AddSessionAsync([1]);
        await AddSessionAsync([2]);

        await ResetAsync(await ResetTokenAsync());

        Assert.IsTrue((await TokensAsync()).All(t => t.DeviceHash is null));
    }

    [TestMethod]
    public async Task Forgot_for_an_unknown_email_succeeds_and_sends_nothing()
    {
        await CreateUserAsync();

        var response = await ForgotAsync("nobody@example.com");

        Assert.IsTrue(response.IsValid);
        _email.DidNotReceiveWithAnyArgs().Enqueue(default!);
    }

    [TestMethod]
    public async Task Forgot_for_an_unconfirmed_account_succeeds_and_sends_nothing()
    {
        await CreateUserAsync(emailConfirmed: false);

        var response = await ForgotAsync(Email);

        Assert.IsTrue(response.IsValid);
        _email.DidNotReceiveWithAnyArgs().Enqueue(default!);
    }

    [TestMethod]
    public async Task The_emailed_token_resets_the_password()
    {
        await CreateUserAsync();
        string body = string.Empty;
        _email.When(e => e.Enqueue(Arg.Any<EmailMessage>())).Do(c => body = c.Arg<EmailMessage>().TextBody);

        await ForgotAsync(Email);
        var url = body[body.IndexOf("https://", StringComparison.Ordinal)..].Split(['\r', '\n'])[0];
        var query = System.Web.HttpUtility.ParseQueryString(new Uri(url).Fragment.TrimStart('#'));
        var response = await ResetAsync(query["token"]!, userId: Guid.Parse(query["userId"]!));

        Assert.IsTrue(response.IsValid);
    }

    [TestMethod]
    public async Task Reset_sets_the_password_updates_the_stamp_and_revokes_every_session()
    {
        await CreateUserAsync();
        await AddSessionAsync();
        await AddSessionAsync();
        var oldStamp = _user.SecurityStamp;

        var response = await ResetAsync(await ResetTokenAsync());

        Assert.IsTrue(response.IsValid);
        var user = await ReloadUserAsync();
        Assert.IsTrue(await _userManager.CheckPasswordAsync(user, NewPassword));
        Assert.AreNotEqual(oldStamp, user.SecurityStamp);
        Assert.IsTrue((await TokensAsync()).All(t => t.RevokedAt is not null));
    }

    [TestMethod]
    public async Task Reset_audits_emails_and_clears_a_lockout()
    {
        await CreateUserAsync();
        await _userManager.SetLockoutEndDateAsync(_user, DateTimeOffset.UtcNow.AddMinutes(10));
        await AddSessionAsync();

        await ResetAsync(await ResetTokenAsync());

        var entry = await _context.AuditLogs.SingleAsync();
        Assert.AreEqual(AuditAction.LoginPasswordReset, entry.Action);
        Assert.AreEqual(_user.Id, entry.ActorUserId);
        Assert.IsFalse(await _userManager.IsLockedOutAsync(await ReloadUserAsync()));
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == Email));
    }

    [TestMethod]
    public async Task Reset_with_a_wrong_token_fails_without_changing_anything()
    {
        await CreateUserAsync();
        await AddSessionAsync();

        var response = await ResetAsync("not-a-valid-token");

        Assert.AreEqual(ResetPasswordCommandHandler.InvalidLink, response.Errors![""].Single());
        Assert.IsTrue(await _userManager.CheckPasswordAsync(await ReloadUserAsync(), Password));
        Assert.IsTrue((await TokensAsync()).All(t => t.RevokedAt is null));
    }

    [TestMethod]
    public async Task A_reset_token_works_only_once()
    {
        await CreateUserAsync();
        var token = await ResetTokenAsync();
        await ResetAsync(token);

        var second = await ResetAsync(token, "yet another long passphrase");

        Assert.AreEqual(ResetPasswordCommandHandler.InvalidLink, second.Errors![""].Single());
        Assert.IsTrue(await _userManager.CheckPasswordAsync(await ReloadUserAsync(), NewPassword));
    }

    [TestMethod]
    public async Task Reset_for_an_unknown_user_gives_the_same_error()
    {
        await CreateUserAsync();

        var response = await ResetAsync(await ResetTokenAsync(), userId: Guid.NewGuid());

        Assert.AreEqual(ResetPasswordCommandHandler.InvalidLink, response.Errors![""].Single());
    }

    [TestMethod]
    public async Task Reset_for_an_unconfirmed_account_is_refused()
    {
        await CreateUserAsync(emailConfirmed: false);

        var response = await ResetAsync(await ResetTokenAsync());

        Assert.AreEqual(ResetPasswordCommandHandler.InvalidLink, response.Errors![""].Single());
        Assert.IsTrue(await _userManager.CheckPasswordAsync(await ReloadUserAsync(), Password));
    }

    [TestMethod]
    public async Task Reset_with_a_weak_password_fails_on_the_new_password_and_keeps_the_token_valid()
    {
        await CreateUserAsync();
        var token = await ResetTokenAsync();

        var weak = await ResetAsync(token, "short");
        var good = await ResetAsync(token);

        Assert.IsTrue(weak.Errors!.ContainsKey(nameof(ResetPasswordCommand.NewPassword)));
        Assert.IsTrue(good.IsValid);
    }
}