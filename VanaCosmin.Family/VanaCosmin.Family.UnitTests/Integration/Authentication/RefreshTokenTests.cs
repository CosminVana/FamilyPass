using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using NSubstitute;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Authentication.Commands.RefreshSession;
using VanaCosmin.Family.Application.Authentication.Commands.UserLogin;
using VanaCosmin.Family.Application.Authentication.Commands.UserLogout;
using VanaCosmin.Family.Application.Authentication.Dto;
using VanaCosmin.Family.Application.Authentication.Maintenance;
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
public sealed class RefreshTokenTests : IDisposable
{
    private const string Email = "ana@example.com";
    private const string Password = "a long and unique passphrase";

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly TestTimeProvider _time = new();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly IRequestInfoService _requestInfo = Substitute.For<IRequestInfoService>();

    public RefreshTokenTests()
    {
        _context = _factory.CreateContext();
        _userManager = UserManagerFactory.Create(_context);
        _requestInfo.IpAddress.Returns("203.0.113.7");
        _requestInfo.UserAgent.Returns("Firefox");
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private RefreshTokenService RefreshTokens() => new(TestConfigs.Jwt(), _requestInfo, _time);

    private TokenService Tokens() => new(TestConfigs.Jwt(), _time);

    private SessionValidator Sessions() => new(_context, new MemoryCache(new MemoryCacheOptions()), _time);

    private async Task<AuthenticationResultDto> SignInAsync()
    {
        await _userManager.CreateAsync(new ApplicationUser { Email = Email, UserName = Email, EmailConfirmed = true }, Password);

        var response = await new UserLoginCommandHandler(_userManager, Tokens(), RefreshTokens(), _context,
                new AuditService(_context, _requestInfo, Substitute.For<ICurrentUserService>(), _time), _email, _requestInfo, _time)
            .Handle(new UserLoginCommand { Email = Email, Password = Password, DeviceName = "Laptop" }, CancellationToken.None);

        Assert.IsTrue(response.IsValid);
        return response.Result!;
    }

    private Task<CommandResponse<AuthenticationResultDto>> RefreshAsync(string token, ApplicationDbContext? context = null)
    {
        _context.ChangeTracker.Clear();
        return new RefreshSessionCommandHandler(context ?? _context, _userManager, Tokens(), RefreshTokens(),
                new AuditService(_context, _requestInfo, Substitute.For<ICurrentUserService>(), _time), _email, Sessions(), TestConfigs.Jwt(), _time)
            .Handle(new RefreshSessionCommand { RefreshToken = token }, CancellationToken.None);
    }

    private Task<CommandResponse> LogoutAsync(string? token) =>
        new UserLogoutCommandHandler(_context, new AuditService(_context, _requestInfo, Substitute.For<ICurrentUserService>(), _time), Sessions(), _time)
            .Handle(new UserLogoutCommand { RefreshToken = token }, CancellationToken.None);

    private static byte[] HashOf(string token) => SHA256.HashData(WebEncoders.Base64UrlDecode(token));

    private Task<List<RefreshToken>> TokensInDbAsync() => _context.RefreshTokens.AsNoTracking().ToListAsync();

    private static void AssertInvalid(CommandResponse response)
    {
        Assert.IsFalse(response.IsValid);
        Assert.AreEqual(RefreshSessionCommandHandler.InvalidSession, response.Errors[""].Single());
    }

    [TestMethod]
    public async Task Login_stores_only_the_hash_of_a_random_32_byte_token()
    {
        var result = await SignInAsync();

        var stored = (await TokensInDbAsync()).Single();
        Assert.HasCount(32, WebEncoders.Base64UrlDecode(result.RefreshToken.Value));
        CollectionAssert.AreEqual(HashOf(result.RefreshToken.Value), stored.TokenHash);
        Assert.AreEqual("Laptop", stored.DeviceName);
        Assert.AreEqual("203.0.113.7", stored.IpAddress);
        Assert.AreEqual(_time.Now.UtcDateTime.AddDays(14), stored.ExpiresAt);
        Assert.AreEqual(result.RefreshToken.ExpiresAt, stored.ExpiresAt);

        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(result.Token.AccessToken);
        Assert.AreEqual(stored.SessionId.ToString(), jwt.Claims.Single(c => c.Type == TokenService.SessionIdClaimType).Value);
        Assert.AreEqual(600, result.Token.ExpiresIn);
        Assert.AreEqual(TimeSpan.FromMinutes(10), jwt.ValidTo - jwt.ValidFrom);
    }

    [TestMethod]
    public async Task Refresh_rotates_the_token_within_the_same_session()
    {
        var first = await SignInAsync();
        _time.Advance(TimeSpan.FromMinutes(9));

        var response = await RefreshAsync(first.RefreshToken.Value);

        Assert.IsTrue(response.IsValid);
        var second = response.Result!.RefreshToken;
        Assert.AreNotEqual(first.RefreshToken.Value, second.Value);

        var tokens = await TokensInDbAsync();
        var old = tokens.Single(t => t.TokenHash.SequenceEqual(HashOf(first.RefreshToken.Value)));
        var current = tokens.Single(t => t.TokenHash.SequenceEqual(HashOf(second.Value)));
        CollectionAssert.AreEqual(current.TokenHash, old.ReplacedByTokenHash);
        Assert.AreEqual(old.SessionId, current.SessionId);
        Assert.IsNull(current.RevokedAt);
        Assert.AreEqual(_time.Now.UtcDateTime.AddDays(14), current.ExpiresAt, "Sliding lifetime");
        Assert.AreEqual(old.CreatedAt, current.SessionStartedAt);
        Assert.IsNotNull(current.DeviceHash);
        CollectionAssert.AreEqual(old.DeviceHash, current.DeviceHash);
    }

    [TestMethod]
    public async Task Reusing_a_rotated_token_revokes_the_whole_session_audits_and_emails()
    {
        var first = await SignInAsync();
        var second = (await RefreshAsync(first.RefreshToken.Value)).Result!.RefreshToken;
        _time.Advance(TimeSpan.FromMinutes(1));

        var reuse = await RefreshAsync(first.RefreshToken.Value);

        AssertInvalid(reuse);
        Assert.IsTrue((await TokensInDbAsync()).All(t => t.RevokedAt == _time.Now.UtcDateTime));
        Assert.IsTrue((await TokensInDbAsync()).All(t => t.DeviceHash is null), "the device is announced again at its next sign-in");
        var audit = await _context.AuditLogs.SingleAsync(a => a.Action != AuditAction.SignedIn);
        Assert.AreEqual(AuditAction.RefreshTokenReuseDetected, audit.Action);
        Assert.AreEqual(AuditTargetType.Session, audit.TargetType);
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == Email && m.Subject.Contains("signed out a session")));
        AssertInvalid(await RefreshAsync(second.Value));
    }

    [TestMethod]
    public async Task Replay_within_the_grace_window_is_a_concurrent_refresh_not_reuse()
    {
        var first = await SignInAsync();
        var second = (await RefreshAsync(first.RefreshToken.Value)).Result!.RefreshToken;
        _time.Advance(TimeSpan.FromSeconds(5));

        var replay = await RefreshAsync(first.RefreshToken.Value);

        Assert.IsFalse(replay.IsValid);
        Assert.AreEqual(RefreshSessionCommandHandler.ConcurrentRefresh, replay.Errors[""].Single());
        Assert.IsTrue((await TokensInDbAsync()).All(t => t.RevokedAt is null));
        _email.DidNotReceiveWithAnyArgs().Enqueue(default!);
        Assert.IsTrue((await RefreshAsync(second.Value)).IsValid);
    }

    [TestMethod]
    public async Task Expired_token_is_rejected()
    {
        var first = await SignInAsync();
        _time.Advance(TimeSpan.FromDays(14));

        AssertInvalid(await RefreshAsync(first.RefreshToken.Value));
    }

    [TestMethod]
    public async Task A_session_in_constant_use_ends_after_the_maximum_age()
    {
        var token = (await SignInAsync()).RefreshToken;
        for (var day = 10; day < 90; day += 10)
        {
            _time.Advance(TimeSpan.FromDays(10));
            var refreshed = await RefreshAsync(token.Value);
            Assert.IsTrue(refreshed.IsValid, $"day {day}");
            token = refreshed.Result!.RefreshToken;
        }
        Assert.AreEqual(_time.Now.UtcDateTime.AddDays(10), token.ExpiresAt, "the last token ends with the session");
        _time.Advance(TimeSpan.FromDays(10));

        AssertInvalid(await RefreshAsync(token.Value));
    }

    [TestMethod]
    public async Task Changed_security_stamp_ends_the_session()
    {
        var first = await SignInAsync();
        await _userManager.UpdateSecurityStampAsync(await _userManager.FindByEmailAsync(Email) ?? throw new InvalidOperationException());

        AssertInvalid(await RefreshAsync(first.RefreshToken.Value));
        Assert.IsNotNull((await TokensInDbAsync()).Single().RevokedAt);
    }

    [TestMethod]
    [DataRow("")]
    [DataRow("not-a-token")]
    [DataRow("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")]
    public async Task Unknown_or_malformed_tokens_are_rejected(string token)
    {
        await SignInAsync();

        AssertInvalid(await RefreshAsync(token));
    }

    [TestMethod]
    public async Task Logout_revokes_the_token_and_audits()
    {
        var first = await SignInAsync();

        Assert.IsTrue((await LogoutAsync(first.RefreshToken.Value)).IsValid);

        Assert.IsNotNull((await TokensInDbAsync()).Single().RevokedAt);
        Assert.AreEqual(AuditAction.SignedOut, (await _context.AuditLogs.SingleAsync(a => a.Action == AuditAction.SignedOut)).Action);
        AssertInvalid(await RefreshAsync(first.RefreshToken.Value));
        Assert.IsTrue((await LogoutAsync(first.RefreshToken.Value)).IsValid, "Logout is idempotent");
        Assert.IsTrue((await LogoutAsync(null)).IsValid);
        Assert.AreEqual(1, await _context.AuditLogs.CountAsync(a => a.Action == AuditAction.SignedOut));
    }

    [TestMethod]
    public async Task Signing_out_during_a_refresh_leaves_no_active_token()
    {
        var first = await SignInAsync();
        await using var racing = new RacingContext(_factory.Options, () => LogoutAsync(first.RefreshToken.Value).GetAwaiter().GetResult());

        var refresh = await RefreshAsync(first.RefreshToken.Value, racing);

        Assert.IsFalse(refresh.IsValid);
        Assert.AreEqual(RefreshSessionCommandHandler.ConcurrentRefresh, refresh.Errors[""].Single());
        Assert.IsTrue((await TokensInDbAsync()).All(t => t.RevokedAt is not null));
        AssertInvalid(await RefreshAsync(first.RefreshToken.Value));
    }

    [TestMethod]
    public async Task Signing_out_keeps_the_device_known()
    {
        var first = await SignInAsync();

        await LogoutAsync(first.RefreshToken.Value);

        Assert.IsNotNull((await TokensInDbAsync()).Single().DeviceHash);
    }

    [TestMethod]
    public async Task Two_parallel_rotations_of_one_token_cannot_both_succeed()
    {
        await SignInAsync();
        await using var firstContext = _factory.CreateContext();
        await using var secondContext = _factory.CreateContext();
        var a = await firstContext.RefreshTokens.SingleAsync();
        var b = await secondContext.RefreshTokens.SingleAsync();

        a.ReplacedByTokenHash = RandomNumberGenerator.GetBytes(32);
        b.ReplacedByTokenHash = RandomNumberGenerator.GetBytes(32);
        await firstContext.SaveChangesAsync();

        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => secondContext.SaveChangesAsync());
    }

    [TestMethod]
    public async Task Cleanup_deletes_tokens_expired_or_revoked_more_than_30_days_ago()
    {
        var user = new ApplicationUser { Email = Email, UserName = Email };
        await _userManager.CreateAsync(user, Password);
        var now = _time.Now.UtcDateTime;
        RefreshToken Token(DateTime expiresAt, DateTime? revokedAt = null) => new()
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = RandomNumberGenerator.GetBytes(32),
            SessionId = Guid.NewGuid(),
            SecurityStamp = "s",
            CreatedAt = now.AddDays(-60),
            LastUsedAt = now.AddDays(-60),
            ExpiresAt = expiresAt,
            RevokedAt = revokedAt,
        };
        _context.RefreshTokens.AddRange(
            Token(now.AddDays(-31)),
            Token(now.AddDays(5), revokedAt: now.AddDays(-31)),
            Token(now.AddDays(-29)),
            Token(now.AddDays(5), revokedAt: now.AddDays(-1)),
            Token(now.AddDays(5)));
        await _context.SaveChangesAsync();

        var deleted = await new RefreshTokenCleanupJob(_context, _time).PurgeAsync(CancellationToken.None);

        Assert.AreEqual(2, deleted);
        Assert.AreEqual(3, await _context.RefreshTokens.CountAsync());
    }
}