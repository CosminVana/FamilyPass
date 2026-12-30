using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using NSubstitute;
using System.Security.Claims;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Account.Commands.RevokeOtherSessions;
using VanaCosmin.Family.Application.Account.Commands.RevokeSession;
using VanaCosmin.Family.Application.Account.Queries.GetSessions;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Account;

[TestClass]
public sealed class SessionsTests : IDisposable
{
    private const string Firefox = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0";

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly MemoryCache _cache = new(new MemoryCacheOptions());
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _current = Guid.NewGuid();

    public SessionsTests()
    {
        _context = _factory.CreateContext();
        _context.Users.Add(new ApplicationUser { Id = _userId, Email = "ana@example.com", UserName = "ana@example.com" });
        _context.SaveChanges();
    }

    public void Dispose()
    {
        _cache.Dispose();
        _context.Dispose();
        _factory.Dispose();
    }

    private DateTime Now => _time.GetUtcNow().UtcDateTime;

    private TestCurrentUser User(Guid? sessionId = null) =>
        TestCurrentUser.Create(_userId, extraClaims: new Claim(TokenService.SessionIdClaimType, (sessionId ?? _current).ToString()));

    private RefreshToken Token(Guid sessionId, DateTime createdAt, string? deviceName = "Laptop", Guid? userId = null) => new()
    {
        Id = Guid.NewGuid(),
        UserId = userId ?? _userId,
        TokenHash = RandomNumberGenerator.GetBytes(32),
        SessionId = sessionId,
        DeviceName = deviceName,
        UserAgent = Firefox,
        SecurityStamp = "stamp",
        SessionStartedAt = createdAt,
        CreatedAt = createdAt,
        LastUsedAt = createdAt,
        ExpiresAt = createdAt.AddDays(30),
    };

    private async Task SessionAsync(Guid sessionId, DateTime signedInAt, int refreshes = 0, string deviceName = "Laptop")
    {
        var previous = Token(sessionId, signedInAt, deviceName);
        _context.RefreshTokens.Add(previous);
        for (var i = 1; i <= refreshes; i++)
        {
            var next = Token(sessionId, signedInAt.AddHours(i), deviceName);
            next.SessionStartedAt = signedInAt;
            previous.ReplacedByTokenHash = next.TokenHash;
            _context.RefreshTokens.Add(next);
            previous = next;
        }
        await _context.SaveChangesAsync();
    }

    private async Task NewDeviceAuditAsync(Guid sessionId, DateTime at)
    {
        _context.AuditLogs.Add(new AuditLog
        {
            Id = Guid.NewGuid(),
            ActorUserId = _userId,
            Action = AuditAction.NewDeviceLogin,
            TargetType = AuditTargetType.Session,
            TargetId = sessionId,
            Timestamp = at,
        });
        await _context.SaveChangesAsync();
    }

    private SessionValidator Validator() => new(_context, _cache, _time);

    private GetSessionsQueryHandler QueryHandler() => new(_context, _time);

    private AuditService Audit() => new(_context, Substitute.For<IRequestInfoService>(), Substitute.For<ICurrentUserService>(), _time);

    private async Task<IReadOnlyList<Application.Account.Dto.SessionDto>> ListAsync()
    {
        var query = new GetSessionsQuery();
        query.SetExecutingUser(User());
        return (await QueryHandler().Handle(query, CancellationToken.None))!;
    }

    [TestMethod]
    public async Task A_refreshed_session_is_listed_once_with_its_sign_in_and_last_refresh()
    {
        var signedInAt = Now.AddDays(-3);
        await SessionAsync(_current, signedInAt, refreshes: 2);

        var session = (await ListAsync()).Single();

        Assert.AreEqual(_current, session.Id);
        Assert.AreEqual(signedInAt, session.CreatedAt);
        Assert.AreEqual(signedInAt.AddHours(2), session.LastUsedAt);
        Assert.AreEqual("Firefox", session.Browser);
        Assert.AreEqual("Windows", session.OperatingSystem);
        Assert.IsTrue(session.IsCurrent);
    }

    [TestMethod]
    public async Task Signed_out_expired_and_other_users_sessions_are_not_listed()
    {
        await SessionAsync(_current, Now.AddHours(-1));
        var revoked = Token(Guid.NewGuid(), Now.AddHours(-2));
        revoked.RevokedAt = Now.AddHours(-1);
        var expired = Token(Guid.NewGuid(), Now.AddDays(-40));
        var otherUser = Guid.NewGuid();
        _context.Users.Add(new ApplicationUser { Id = otherUser, Email = "bob@example.com", UserName = "bob@example.com" });
        _context.RefreshTokens.AddRange(revoked, expired, Token(Guid.NewGuid(), Now, userId: otherUser));
        await _context.SaveChangesAsync();

        var sessions = await ListAsync();

        Assert.AreEqual(_current, sessions.Single().Id);
    }

    [TestMethod]
    public async Task The_current_session_comes_first_then_the_most_recently_used()
    {
        var older = Guid.NewGuid();
        var newer = Guid.NewGuid();
        await SessionAsync(older, Now.AddDays(-2), deviceName: "Old");
        await SessionAsync(_current, Now.AddDays(-5));
        await SessionAsync(newer, Now.AddHours(-1), deviceName: "New");

        var ids = (await ListAsync()).Select(s => s.Id).ToArray();

        CollectionAssert.AreEqual(new[] { _current, newer, older }, ids);
    }

    [TestMethod]
    public async Task A_new_device_counts_as_new_for_seven_days()
    {
        var recent = Guid.NewGuid();
        var old = Guid.NewGuid();
        await SessionAsync(_current, Now.AddDays(-20));
        await SessionAsync(recent, Now.AddDays(-6), deviceName: "Phone");
        await SessionAsync(old, Now.AddDays(-8), deviceName: "Tablet");
        await NewDeviceAuditAsync(recent, Now.AddDays(-6));
        await NewDeviceAuditAsync(old, Now.AddDays(-8));

        var sessions = await ListAsync();

        Assert.IsTrue(sessions.Single(s => s.Id == recent).IsNewDevice);
        Assert.IsFalse(sessions.Single(s => s.Id == old).IsNewDevice);
        Assert.IsFalse(sessions.Single(s => s.Id == _current).IsNewDevice);
    }

    [TestMethod]
    public async Task The_summary_ignores_a_new_device_that_is_the_current_one()
    {
        var other = Guid.NewGuid();
        await SessionAsync(_current, Now.AddDays(-1));
        await SessionAsync(other, Now.AddDays(-20));
        await NewDeviceAuditAsync(_current, Now.AddDays(-1));
        var query = new GetSessionsSummaryQuery();
        query.SetExecutingUser(User());

        var summary = (await QueryHandler().Handle(query, CancellationToken.None))!;

        Assert.AreEqual(2, summary.Total);
        Assert.AreEqual(1, summary.Others);
        Assert.IsFalse(summary.HasNewDevice);
    }

    [TestMethod]
    public async Task The_sign_in_time_survives_the_clean_up_of_older_tokens()
    {
        var token = Token(_current, Now.AddDays(-1));
        token.SessionStartedAt = Now.AddDays(-60);
        _context.RefreshTokens.Add(token);
        await _context.SaveChangesAsync();

        Assert.AreEqual(Now.AddDays(-60), (await ListAsync()).Single().CreatedAt);
    }

    [TestMethod]
    public async Task Revoking_a_session_revokes_its_whole_chain_and_audits_it()
    {
        var phone = Guid.NewGuid();
        await SessionAsync(_current, Now.AddDays(-1));
        await SessionAsync(phone, Now.AddDays(-2), refreshes: 2, deviceName: "Phone");
        var command = new RevokeSessionCommand { SessionId = phone };
        command.SetExecutingUser(User());

        var response = await new RevokeSessionCommandHandler(_context, Audit(), Validator(), _time).Handle(command, CancellationToken.None);

        Assert.IsTrue(response!.IsValid);
        var tokens = await _context.RefreshTokens.AsNoTracking().Where(t => t.SessionId == phone).ToListAsync();
        Assert.IsTrue(tokens.All(t => t.RevokedAt == Now));
        Assert.IsNull((await _context.RefreshTokens.AsNoTracking().SingleAsync(t => t.SessionId == _current)).RevokedAt);
        var audit = await _context.AuditLogs.AsNoTracking().SingleAsync(a => a.Action == AuditAction.SessionRevoked);
        Assert.AreEqual(phone, audit.TargetId);
        Assert.AreEqual(_userId, audit.ActorUserId);
    }

    [TestMethod]
    public async Task Revoking_the_current_or_an_ended_session_is_refused()
    {
        var ended = Guid.NewGuid();
        await SessionAsync(_current, Now.AddDays(-1));
        var token = Token(ended, Now.AddDays(-1));
        token.RevokedAt = Now;
        _context.RefreshTokens.Add(token);
        await _context.SaveChangesAsync();
        var handler = new RevokeSessionCommandHandler(_context, Audit(), Validator(), _time);

        var current = new RevokeSessionCommand { SessionId = _current };
        current.SetExecutingUser(User());
        var gone = new RevokeSessionCommand { SessionId = ended };
        gone.SetExecutingUser(User());

        var currentResponse = await handler.Handle(current, CancellationToken.None);
        Assert.IsFalse(currentResponse!.IsValid);
        Assert.AreEqual(RevokeSessionCommandHandler.CurrentSession, currentResponse.Errors![nameof(RevokeSessionCommand.SessionId)].Single());
        Assert.IsNull(await handler.Handle(gone, CancellationToken.None));
    }

    [TestMethod]
    public async Task Revoking_all_others_keeps_the_current_session_and_audits_each_signed_in_one()
    {
        var phone = Guid.NewGuid();
        var tablet = Guid.NewGuid();
        await SessionAsync(_current, Now.AddDays(-1));
        await SessionAsync(phone, Now.AddDays(-2), refreshes: 1);
        await SessionAsync(tablet, Now.AddDays(-3));
        var command = new RevokeOtherSessionsCommand { Except = RevokeOtherSessionsCommand.ExceptCurrent };
        command.SetExecutingUser(User());

        var response = await new RevokeOtherSessionsCommandHandler(_context, Audit(), Validator(), _time).Handle(command, CancellationToken.None);

        Assert.IsTrue(response.IsValid);
        var active = await _context.RefreshTokens.AsNoTracking().Where(t => t.RevokedAt == null).Select(t => t.SessionId).ToListAsync();
        CollectionAssert.AreEqual(new[] { _current }, active);
        var audited = await _context.AuditLogs.AsNoTracking().Where(a => a.Action == AuditAction.SessionRevoked).Select(a => a.TargetId).ToListAsync();
        CollectionAssert.AreEquivalent(new Guid?[] { phone, tablet }, audited);
    }

    [TestMethod]
    public void Only_except_current_is_accepted()
    {
        var validator = new RevokeOtherSessionsCommandValidator();

        Assert.IsTrue(validator.Validate(new RevokeOtherSessionsCommand { Except = "current" }).IsValid);
        Assert.IsFalse(validator.Validate(new RevokeOtherSessionsCommand()).IsValid);
        Assert.IsFalse(validator.Validate(new RevokeOtherSessionsCommand { Except = "all" }).IsValid);
        Assert.IsFalse(new RevokeSessionCommandValidator().Validate(new RevokeSessionCommand()).IsValid);
    }

    [TestMethod]
    public async Task The_validator_accepts_a_signed_in_session_and_refuses_ended_and_foreign_ones()
    {
        var revoked = Guid.NewGuid();
        await SessionAsync(_current, Now.AddDays(-1), refreshes: 1);
        var token = Token(revoked, Now.AddDays(-1));
        token.RevokedAt = Now;
        _context.RefreshTokens.Add(token);
        await _context.SaveChangesAsync();

        Assert.IsTrue(await Validator().IsActiveAsync(_userId, _current, CancellationToken.None));
        Assert.IsFalse(await Validator().IsActiveAsync(_userId, revoked, CancellationToken.None));
        Assert.IsFalse(await Validator().IsActiveAsync(Guid.NewGuid(), _current, CancellationToken.None), "the sid of another user");
        Assert.IsFalse(await Validator().IsActiveAsync(_userId, Guid.NewGuid(), CancellationToken.None));
    }

    [TestMethod]
    public async Task The_answer_is_cached_until_the_session_is_forgotten()
    {
        await SessionAsync(_current, Now.AddDays(-1));
        Assert.IsTrue(await Validator().IsActiveAsync(_userId, _current, CancellationToken.None));

        await _context.RefreshTokens.ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, Now));

        Assert.IsTrue(await Validator().IsActiveAsync(_userId, _current, CancellationToken.None), "cached for up to a minute");
        Validator().Forget(_current);
        Assert.IsFalse(await Validator().IsActiveAsync(_userId, _current, CancellationToken.None));
    }
}