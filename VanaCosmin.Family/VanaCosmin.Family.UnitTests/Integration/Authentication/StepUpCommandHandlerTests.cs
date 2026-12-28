using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using VanaCosmin.Family.Application.Authentication.Commands.StepUp;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Authentication;

[TestClass]
public sealed class StepUpCommandHandlerTests : IDisposable
{
    private const string Email = "ana@example.com";
    private const string Password = "a long and unique passphrase";

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly TestTimeProvider _time = new();
    private readonly Guid _sessionId = Guid.NewGuid();
    private ApplicationUser _user = null!;

    public StepUpCommandHandlerTests()
    {
        _context = _factory.CreateContext();
        _userManager = UserManagerFactory.Create(_context);
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private async Task CreateUserAsync()
    {
        _user = new ApplicationUser { Email = Email, UserName = Email, EmailConfirmed = true };
        Assert.IsTrue((await _userManager.CreateAsync(_user, Password)).Succeeded);
    }

    private Task<CommandResponse<TokenDto>> StepUpAsync(
        string password, bool withSession = true)
    {
        Claim[] claims = withSession ? [new Claim(TokenService.SessionIdClaimType, _sessionId.ToString())] : [];
        var command = new StepUpCommand { Password = password };
        command.SetExecutingUser(TestCurrentUser.Create(_user.Id, Email, claims));
        var handler = new StepUpCommandHandler(_userManager, new TokenService(TestConfigs.Jwt(), _time), _context,
            new AuditService(_context, Substitute.For<IRequestInfoService>(), Substitute.For<ICurrentUserService>(), _time), _time);

        return handler.Handle(command, CancellationToken.None);
    }

    private Task<List<AuditLog>> AuditAsync() => _context.AuditLogs.AsNoTracking().OrderBy(a => a.Timestamp).ToListAsync();

    [TestMethod]
    public async Task The_right_password_returns_a_token_for_the_same_session_with_a_fresh_step_up_claim()
    {
        await CreateUserAsync();

        var response = await StepUpAsync(Password);

        Assert.IsTrue(response.IsValid);
        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(response.Result!.AccessToken);
        var principal = new ClaimsPrincipal(new ClaimsIdentity(jwt.Claims));
        Assert.AreEqual(_sessionId, TokenService.GetSessionId(principal));
        Assert.AreEqual(_time.GetUtcNow().ToUnixTimeSeconds(), new DateTimeOffset(TokenService.GetStepUpAt(principal)!.Value).ToUnixTimeSeconds());
    }

    [TestMethod]
    public async Task The_right_password_is_audited_and_clears_earlier_failures()
    {
        await CreateUserAsync();
        await StepUpAsync("not the password");

        await StepUpAsync(Password);

        var audit = await AuditAsync();
        CollectionAssert.AreEqual(new[] { AuditAction.StepUpFailed, AuditAction.StepUp }, audit.Select(a => a.Action).ToArray());
        Assert.AreEqual(0, (await _context.Users.AsNoTracking().SingleAsync(u => u.Id == _user.Id)).AccessFailedCount);
        Assert.AreEqual(_sessionId, audit[1].TargetId);
        Assert.AreEqual(_user.Id, audit[1].ActorUserId);
        StringAssert.Contains(audit[1].Details, _sessionId.ToString());
    }

    [TestMethod]
    public async Task A_wrong_password_is_refused_audited_and_counts_toward_lockout()
    {
        await CreateUserAsync();

        var response = await StepUpAsync("not the password");

        Assert.IsFalse(response.IsValid);
        Assert.AreEqual(StepUpCommandHandler.WrongPassword, response.Errors![StepUpCommandHandler.PasswordKey].Single());
        Assert.AreEqual(1, (await _context.Users.AsNoTracking().SingleAsync(u => u.Id == _user.Id)).AccessFailedCount);
        Assert.AreEqual(AuditAction.StepUpFailed, (await AuditAsync()).Single().Action);
    }

    [TestMethod]
    public async Task Five_wrong_passwords_lock_the_account_even_for_the_right_one()
    {
        await CreateUserAsync();

        CommandResponse<TokenDto> response = null!;
        for (var i = 0; i < IdentityPolicy.MaxFailedAccessAttempts; i++)
            response = await StepUpAsync("not the password");

        Assert.IsTrue(response.Errors!.ContainsKey(StepUpCommandHandler.LockedOutKey));
        Assert.IsTrue(await _userManager.IsLockedOutAsync(_user));
        Assert.IsTrue((await AuditAsync()).Any(a => a.Action == AuditAction.AccountLockedOut));

        var right = await StepUpAsync(Password);

        Assert.IsFalse(right.IsValid);
        Assert.IsTrue(right.Errors!.ContainsKey(StepUpCommandHandler.LockedOutKey));
    }

    [TestMethod]
    public async Task A_token_without_a_session_is_unauthorized()
    {
        await CreateUserAsync();

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => StepUpAsync(Password, withSession: false));
    }

    [TestMethod]
    public void The_validator_requires_a_password()
    {
        var validator = new StepUpCommandValidator();

        Assert.IsFalse(validator.Validate(new StepUpCommand()).IsValid);
        Assert.IsTrue(validator.Validate(new StepUpCommand { Password = "x" }).IsValid);
    }
}