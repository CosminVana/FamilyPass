using NSubstitute;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Shared.Services;

[TestClass]
public class AuditServiceTests
{
    private readonly DbContextMockBuilder _db = new DbContextMockBuilder().With(c => c.AuditLogs, []);
    private readonly IRequestInfoService _requestInfo = Substitute.For<IRequestInfoService>();
    private readonly ICurrentUserService _currentUser = Substitute.For<ICurrentUserService>();
    private readonly TestTimeProvider _time = new();

    private AuditService Service() => new(_db.Build(), _requestInfo, _currentUser, _time);

    private AuditLog Added() => (AuditLog)_db.Set<AuditLog>().ReceivedCalls().Single().GetArguments()[0]!;

    [TestMethod]
    public async Task Fills_request_metadata_actor_and_timestamp()
    {
        var user = TestCurrentUser.Create();
        var target = Guid.NewGuid();
        _currentUser.GetAsync().Returns(user);
        _requestInfo.IpAddress.Returns("203.0.113.7");
        _requestInfo.UserAgent.Returns("Mozilla/5.0");

        await Service().LogAsync(AuditAction.SignedOut, AuditTargetType.Session, target, new SessionAuditDetails(target, "Laptop"));

        var entry = Added();
        Assert.AreEqual(user.UserId, entry.ActorUserId);
        Assert.AreEqual(AuditAction.SignedOut, entry.Action);
        Assert.AreEqual(AuditTargetType.Session, entry.TargetType);
        Assert.AreEqual(target, entry.TargetId);
        Assert.AreEqual(_time.Now.UtcDateTime, entry.Timestamp);
        Assert.AreEqual("203.0.113.7", entry.IpAddress);
        Assert.AreEqual("Mozilla/5.0", entry.UserAgent);
        Assert.AreEqual($"{{\"sessionId\":\"{target}\",\"deviceName\":\"Laptop\"}}", entry.Details);
    }

    [TestMethod]
    public async Task Explicit_actor_wins_and_missing_request_data_stays_null()
    {
        var actor = Guid.NewGuid();
        _requestInfo.IpAddress.Returns((string?)null);
        _requestInfo.UserAgent.Returns((string?)null);

        await Service().LogAsync(AuditAction.SignInFailed, AuditTargetType.User, actor, actorUserId: actor);

        var entry = Added();
        Assert.AreEqual(actor, entry.ActorUserId);
        Assert.IsNull(entry.IpAddress);
        Assert.IsNull(entry.UserAgent);
        Assert.IsNull(entry.Details);
        await _currentUser.DidNotReceive().GetAsync();
    }

    [TestMethod]
    public async Task Long_user_agents_are_truncated()
    {
        _requestInfo.UserAgent.Returns(new string('x', 2000));

        await Service().LogAsync(AuditAction.SignedIn, AuditTargetType.User, null);

        Assert.HasCount(AuditService.MaxUserAgentLength, Added().UserAgent!);
    }

    [TestMethod]
    public async Task Entry_is_not_saved_by_the_service_itself()
    {
        var context = _db.Build();

        await new AuditService(context, _requestInfo, _currentUser, _time).LogAsync(AuditAction.SignedIn, AuditTargetType.User, null);

        await context.DidNotReceive().SaveChangesAsync(Arg.Any<CancellationToken>());
    }
}