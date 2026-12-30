using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using NSubstitute;
using System.Security.Claims;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Account;
using VanaCosmin.Family.Application.Account.Commands.ConfirmEmailChange;
using VanaCosmin.Family.Application.Account.Commands.RequestEmailChange;
using VanaCosmin.Family.Application.Account.Commands.UpdateAccount;
using VanaCosmin.Family.Application.Account.Dto;
using VanaCosmin.Family.Application.Account.Queries.GetAccount;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Account;

[TestClass]
public sealed class AccountEmailChangeTests : IDisposable
{
    private const string OldEmail = "ana@example.com";
    private const string NewEmail = "ana.new@example.com";

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly TestTimeProvider _time = new();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly List<EmailMessage> _sent = [];
    private readonly AuditService _audit;
    private readonly MemoryCache _cache = new(new MemoryCacheOptions());
    private readonly Guid _currentSession = Guid.NewGuid();
    private ApplicationUser _user = null!;

    public AccountEmailChangeTests()
    {
        _context = _factory.CreateContext();
        _userManager = UserManagerFactory.Create(_context);
        _audit = new AuditService(_context, Substitute.For<IRequestInfoService>(), Substitute.For<ICurrentUserService>(), _time);
        _email.When(e => e.Enqueue(Arg.Any<EmailMessage>())).Do(call => _sent.Add(call.Arg<EmailMessage>()));
    }

    public void Dispose()
    {
        _cache.Dispose();
        _context.Dispose();
        _factory.Dispose();
    }

    private async Task CreateUserAsync()
    {
        _user = new ApplicationUser { Email = OldEmail, UserName = OldEmail, EmailConfirmed = true, CreatedAt = _time.GetUtcNow().UtcDateTime };
        Assert.IsTrue((await _userManager.CreateAsync(_user, "a long and unique passphrase")).Succeeded);
    }

    private T As<T>(T request) where T : class
    {
        ((dynamic)request).SetExecutingUser(TestCurrentUser.Create(_user.Id,
            extraClaims: new Claim(TokenService.SessionIdClaimType, _currentSession.ToString())));
        return request;
    }

    private Task<CommandResponse<AccountDto>?> RequestAsync(string newEmail) =>
        new RequestEmailChangeCommandHandler(_userManager, _context, _audit, _email, new FrontendConfig { BaseUrl = "https://app.example.test" }, _time)
            .Handle(As(new RequestEmailChangeCommand { Change = new() { NewEmail = newEmail } }), CancellationToken.None);

    private Task<CommandResponse<AccountDto>?> ConfirmAsync(string email, string token) =>
        new ConfirmEmailChangeCommandHandler(_userManager, _context, _audit, _email, new SessionValidator(_context, _cache, _time), _time)
            .Handle(As(new ConfirmEmailChangeCommand { Confirmation = new() { Email = email, Token = token } }), CancellationToken.None);

    [TestMethod]
    public async Task The_account_shows_its_name_and_email_and_the_name_can_change()
    {
        await CreateUserAsync();

        var renamed = await new UpdateAccountCommandHandler(_userManager, _audit, _context)
            .Handle(As(new UpdateAccountCommand { Account = new() { Name = "  Ana  " } }), CancellationToken.None);
        var account = await new GetAccountQueryHandler(_userManager).Handle(As(new GetAccountQuery()), CancellationToken.None);

        Assert.IsTrue(renamed!.IsValid);
        Assert.AreEqual("Ana", account!.Name);
        Assert.AreEqual(OldEmail, account.Email);
        Assert.IsTrue(account.EmailConfirmed);
        Assert.IsNotNull(account.CreatedAt);
        Assert.IsNull(account.PendingEmail);
        Assert.IsTrue(await _context.AuditLogs.AnyAsync(a => a.Action == AuditAction.AccountUpdated));
    }

    [TestMethod]
    public void The_request_needs_step_up_and_the_auth_key()
    {
        Assert.IsTrue(typeof(RequestEmailChangeCommand).IsDefined(typeof(RequiresStepUpAttribute), inherit: true));
        Assert.IsTrue(typeof(IRequiresAuthKey).IsAssignableFrom(typeof(RequestEmailChangeCommand)));
        Assert.IsFalse(typeof(RequestEmailChangeCommand).IsDefined(typeof(AuthKeyExemptAttribute), inherit: true));
        Assert.IsFalse(typeof(ConfirmEmailChangeCommand).IsDefined(typeof(AuthKeyExemptAttribute), inherit: true));
    }

    [TestMethod]
    public async Task A_request_mails_the_new_address_a_link_and_the_old_one_a_notice_without_changing_the_email()
    {
        await CreateUserAsync();

        var response = await RequestAsync(NewEmail);

        Assert.IsTrue(response!.IsValid);
        Assert.AreEqual(NewEmail, response.Result!.PendingEmail);
        Assert.AreEqual(OldEmail, response.Result.Email);
        CollectionAssert.AreEquivalent(new[] { NewEmail, OldEmail }, _sent.Select(m => m.To).ToArray());
        var link = _sent.Single(m => m.To == NewEmail);
        StringAssert.Contains(link.TextBody, "https://app.example.test" + AccountErrors.EmailChangePath);
        Assert.IsTrue(await _context.AuditLogs.AnyAsync(a => a.Action == AuditAction.EmailChangeRequested));
    }

    [TestMethod]
    public async Task The_new_email_must_differ_and_a_used_one_only_gets_a_notice()
    {
        await CreateUserAsync();
        var other = new ApplicationUser { Email = "taken@example.com", UserName = "taken@example.com", EmailConfirmed = true };
        Assert.IsTrue((await _userManager.CreateAsync(other, "another long passphrase")).Succeeded);

        Assert.AreEqual(AccountErrors.SameEmail, (await RequestAsync("ANA@example.com"))!.Errors![nameof(EmailChangeDto.NewEmail)].Single());
        Assert.IsEmpty(_sent);

        var response = await RequestAsync("taken@example.com");

        Assert.IsTrue(response!.IsValid);
        Assert.AreEqual("taken@example.com", response.Result!.PendingEmail);
        CollectionAssert.AreEquivalent(new[] { "taken@example.com", OldEmail }, _sent.Select(m => m.To).ToArray());
        Assert.DoesNotContain("token=", _sent.Single(m => m.To == "taken@example.com").TextBody);
    }

    [TestMethod]
    public async Task An_address_that_got_an_account_meanwhile_is_refused_only_with_a_valid_link()
    {
        await CreateUserAsync();
        await RequestAsync(NewEmail);
        var token = await _userManager.GenerateChangeEmailTokenAsync(_user, NewEmail);
        var other = new ApplicationUser { Email = NewEmail, UserName = NewEmail, EmailConfirmed = true };
        Assert.IsTrue((await _userManager.CreateAsync(other, "another long passphrase")).Succeeded);

        Assert.AreEqual(AccountErrors.EmailChangeLink, (await ConfirmAsync(NewEmail, "guess"))!.Errors![string.Empty].Single());
        Assert.AreEqual(AccountErrors.EmailTaken, (await ConfirmAsync(NewEmail, token))!.Errors![nameof(EmailChangeDto.NewEmail)].Single());
    }

    [TestMethod]
    public async Task Confirming_the_link_changes_the_email_and_tells_both_addresses()
    {
        await CreateUserAsync();
        await RequestAsync(NewEmail);
        _sent.Clear();
        var stamp = (await _userManager.FindByIdAsync(_user.Id.ToString()))!.SecurityStamp;
        var token = await _userManager.GenerateChangeEmailTokenAsync(_user, NewEmail);

        var response = await ConfirmAsync(NewEmail, token);

        Assert.IsTrue(response!.IsValid);
        Assert.AreEqual(NewEmail, response.Result!.Email);
        Assert.IsNull(response.Result.PendingEmail);
        var user = (await _userManager.FindByEmailAsync(NewEmail))!;
        Assert.AreEqual(NewEmail, user.UserName);
        Assert.AreNotEqual(stamp, user.SecurityStamp);
        Assert.IsNull(await _userManager.FindByEmailAsync(OldEmail));
        CollectionAssert.AreEquivalent(new[] { OldEmail, NewEmail }, _sent.Select(m => m.To).ToArray());
        Assert.IsTrue(await _context.AuditLogs.AnyAsync(a => a.Action == AuditAction.EmailChanged));
    }

    [TestMethod]
    public async Task Confirming_the_link_ends_the_other_sessions_at_once_and_keeps_this_one()
    {
        await CreateUserAsync();
        await RequestAsync(NewEmail);
        var other = Guid.NewGuid();
        _context.RefreshTokens.AddRange(Session(_currentSession), Session(other));
        await _context.SaveChangesAsync();
        var validator = new SessionValidator(_context, _cache, _time);
        Assert.IsTrue(await validator.IsActiveAsync(_user.Id, other, CancellationToken.None));

        var response = await ConfirmAsync(NewEmail, await _userManager.GenerateChangeEmailTokenAsync(_user, NewEmail));

        Assert.IsTrue(response!.IsValid);
        Assert.IsFalse(await validator.IsActiveAsync(_user.Id, other, CancellationToken.None));
        Assert.IsTrue(await validator.IsActiveAsync(_user.Id, _currentSession, CancellationToken.None));
        var user = await _context.Users.AsNoTracking().SingleAsync();
        var current = await _context.RefreshTokens.AsNoTracking().SingleAsync(t => t.SessionId == _currentSession);
        Assert.AreEqual(user.SecurityStamp, current.SecurityStamp, "the session must survive the next refresh");
    }

    private RefreshToken Session(Guid sessionId) => new()
    {
        Id = Guid.NewGuid(),
        UserId = _user.Id,
        TokenHash = RandomNumberGenerator.GetBytes(32),
        SessionId = sessionId,
        SecurityStamp = _user.SecurityStamp!,
        ExpiresAt = _time.GetUtcNow().UtcDateTime.AddDays(14),
    };

    [TestMethod]
    public async Task A_wrong_or_replaced_link_changes_nothing()
    {
        await CreateUserAsync();
        await RequestAsync(NewEmail);
        var oldToken = await _userManager.GenerateChangeEmailTokenAsync(_user, NewEmail);
        await RequestAsync("third@example.com");

        var replaced = await ConfirmAsync(NewEmail, oldToken);
        var wrong = await ConfirmAsync("third@example.com", "not-a-token");

        Assert.AreEqual(AccountErrors.EmailChangeLink, replaced!.Errors![string.Empty].Single());
        Assert.AreEqual(AccountErrors.EmailChangeLink, wrong!.Errors![string.Empty].Single());
        Assert.IsNotNull(await _userManager.FindByEmailAsync(OldEmail));
    }
}