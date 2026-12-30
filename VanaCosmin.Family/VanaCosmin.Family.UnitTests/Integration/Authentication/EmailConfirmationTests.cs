using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using VanaCosmin.Family.Application.Authentication.Commands.ConfirmEmail;
using VanaCosmin.Family.Application.Authentication.Commands.ResendEmailConfirmation;
using VanaCosmin.Family.Application.Authentication.Commands.UserLogin;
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
public sealed class EmailConfirmationTests : IDisposable
{
    private const string Email = "ana@example.com";
    private const string Password = "a long and unique passphrase";

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private ApplicationUser _user = null!;

    public EmailConfirmationTests()
    {
        _context = _factory.CreateContext();
        _userManager = UserManagerFactory.Create(_context);
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private async Task CreateUserAsync(bool emailConfirmed = false)
    {
        _user = new ApplicationUser { Email = Email, UserName = Email, EmailConfirmed = emailConfirmed };
        Assert.IsTrue((await _userManager.CreateAsync(_user, Password)).Succeeded);
    }

    private Task<CommandResponse> ConfirmAsync(string token, Guid? userId = null, string password = Password) =>
        new ConfirmEmailCommandHandler(_userManager, _context,
                new AuditService(_context, Substitute.For<IRequestInfoService>(), Substitute.For<ICurrentUserService>(), new TestTimeProvider()))
            .Handle(new ConfirmEmailCommand { UserId = userId ?? _user.Id, Token = token, LoginPassword = password }, CancellationToken.None);

    private Task<CommandResponse> ResendAsync(string email) =>
        new ResendEmailConfirmationCommandHandler(_userManager,
                new EmailConfirmationService(_userManager, _email, new FrontendConfig { BaseUrl = "https://app.example.test" }))
            .Handle(new ResendEmailConfirmationCommand { Email = email }, CancellationToken.None);

    [TestMethod]
    public async Task A_valid_link_confirms_the_email_and_is_audited()
    {
        await CreateUserAsync();
        var token = await _userManager.GenerateEmailConfirmationTokenAsync(_user);

        var response = await ConfirmAsync(token);

        Assert.IsTrue(response.IsValid);
        await using var fresh = _factory.CreateContext();
        Assert.IsTrue((await fresh.Users.SingleAsync()).EmailConfirmed);
        var audit = await fresh.AuditLogs.SingleAsync();
        Assert.AreEqual(AuditAction.EmailConfirmed, audit.Action);
        Assert.AreEqual(AuditTargetType.User, audit.TargetType);
        Assert.AreEqual(_user.Id, audit.TargetId);
        Assert.AreEqual(_user.Id, audit.ActorUserId);
    }

    [TestMethod]
    public async Task Opening_the_link_twice_succeeds_both_times_and_audits_once()
    {
        await CreateUserAsync();
        var token = await _userManager.GenerateEmailConfirmationTokenAsync(_user);

        var first = await ConfirmAsync(token);
        var second = await ConfirmAsync(token);

        Assert.IsTrue(first.IsValid);
        Assert.IsTrue(second.IsValid);
        Assert.AreEqual(1, await _context.AuditLogs.CountAsync());
    }

    [TestMethod]
    public async Task A_wrong_token_is_rejected_and_the_email_stays_unconfirmed()
    {
        await CreateUserAsync();

        var response = await ConfirmAsync("not-a-valid-token");

        Assert.IsFalse(response.IsValid);
        Assert.AreEqual(ConfirmEmailCommandHandler.InvalidLink, response.Errors[string.Empty].Single());
        await using var fresh = _factory.CreateContext();
        Assert.IsFalse((await fresh.Users.SingleAsync()).EmailConfirmed);
        Assert.AreEqual(0, await fresh.AuditLogs.CountAsync());
    }

    [TestMethod]
    public async Task A_token_of_another_user_is_rejected()
    {
        await CreateUserAsync();
        var other = new ApplicationUser { Email = "bo@example.com", UserName = "bo@example.com" };
        await _userManager.CreateAsync(other, Password);
        var otherToken = await _userManager.GenerateEmailConfirmationTokenAsync(other);

        var response = await ConfirmAsync(otherToken);

        Assert.IsFalse(response.IsValid);
    }

    [TestMethod]
    public async Task An_unknown_user_gets_the_same_error_as_a_bad_token()
    {
        await CreateUserAsync();

        var response = await ConfirmAsync("whatever", Guid.NewGuid());

        Assert.IsFalse(response.IsValid);
        Assert.AreEqual(ConfirmEmailCommandHandler.InvalidLink, response.Errors[string.Empty].Single());
    }

    [TestMethod]
    public async Task Resend_queues_a_confirmation_link_that_confirms_the_account()
    {
        await CreateUserAsync();
        EmailMessage? sent = null;
        _email.When(e => e.Enqueue(Arg.Any<EmailMessage>())).Do(call => sent = call.Arg<EmailMessage>());

        var response = await ResendAsync(Email);

        Assert.IsTrue(response.IsValid);
        _email.Received(1).Enqueue(Arg.Any<EmailMessage>());
        Assert.AreEqual(Email, sent!.To);
        var query = System.Web.HttpUtility.ParseQueryString(sent.Link().Fragment.TrimStart('#'));
        Assert.AreEqual("/confirm-email", sent.Link().AbsolutePath);
        Assert.AreEqual(_user.Id.ToString(), query["userId"]);
        Assert.IsTrue((await ConfirmAsync(query["token"]!)).IsValid);
    }

    [TestMethod]
    public async Task Resend_is_silent_for_unknown_and_already_confirmed_accounts()
    {
        await CreateUserAsync(emailConfirmed: true);

        var unknown = await ResendAsync("nobody@example.com");
        var confirmed = await ResendAsync(Email);

        Assert.IsTrue(unknown.IsValid);
        Assert.IsTrue(confirmed.IsValid);
        _email.DidNotReceive().Enqueue(Arg.Any<EmailMessage>());
    }

    [TestMethod]
    public async Task A_wrong_password_confirms_nothing_is_audited_and_leaves_the_link_usable()
    {
        await CreateUserAsync();
        var token = await _userManager.GenerateEmailConfirmationTokenAsync(_user);

        var wrong = await ConfirmAsync(token, password: "somebody else's passphrase");

        Assert.IsFalse(wrong.IsValid);
        Assert.AreEqual(ConfirmEmailCommandHandler.WrongPassword, wrong.Errors[ConfirmEmailCommandHandler.PasswordKey].Single());
        await using (var fresh = _factory.CreateContext())
        {
            Assert.IsFalse((await fresh.Users.SingleAsync()).EmailConfirmed);
            Assert.AreEqual(AuditAction.SignInFailed, (await fresh.AuditLogs.SingleAsync()).Action);
        }
        Assert.IsTrue((await ConfirmAsync(token)).IsValid);
    }

    [TestMethod]
    public async Task Five_wrong_passwords_lock_the_account_even_for_the_right_password()
    {
        await CreateUserAsync();
        var token = await _userManager.GenerateEmailConfirmationTokenAsync(_user);
        for (var attempt = 1; attempt <= 4; attempt++)
            Assert.IsTrue((await ConfirmAsync(token, password: "wrong")).Errors!.ContainsKey(ConfirmEmailCommandHandler.PasswordKey));

        var fifth = await ConfirmAsync(token, password: "wrong");
        var right = await ConfirmAsync(token);

        Assert.IsTrue(fifth.Errors!.ContainsKey(UserLoginCommandHandler.LockedOutKey));
        Assert.IsTrue(right.Errors!.ContainsKey(UserLoginCommandHandler.LockedOutKey));
        Assert.AreEqual(1, await _context.AuditLogs.CountAsync(a => a.Action == AuditAction.AccountLockedOut));
    }

    [TestMethod]
    public async Task A_bad_link_never_reaches_the_password_check()
    {
        await CreateUserAsync();

        var response = await ConfirmAsync("not-a-valid-token", password: "wrong");

        Assert.AreEqual(ConfirmEmailCommandHandler.InvalidLink, response.Errors![string.Empty].Single());
        Assert.AreEqual(0, (await _context.Users.AsNoTracking().SingleAsync()).AccessFailedCount);
    }
}