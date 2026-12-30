using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using System.Security.Cryptography;
using VanaCosmin.Family.Application.Families;
using VanaCosmin.Family.Application.Families.Commands.AnswerFamilyInvitation;
using VanaCosmin.Family.Application.Families.Commands.CreateFamilyInvitation;
using VanaCosmin.Family.Application.Families.Commands.RevokeFamilyInvitation;
using VanaCosmin.Family.Application.Families.Dto;
using VanaCosmin.Family.Application.Families.Maintenance;
using VanaCosmin.Family.Application.Families.Queries.GetFamilyInvitationByToken;
using VanaCosmin.Family.Application.Families.Queries.GetFamilyInvitations;
using VanaCosmin.Family.Application.Families.Queries.GetMyFamilyInvitations;
using VanaCosmin.Family.Application.Families.Queries.GetSentFamilyInvitations;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Users.Queries.GetUserKeys;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Families;

[TestClass]
public sealed class FamilyInvitationHandlersTests : IDisposable
{
    private const string BaseUrl = "https://app.example.test";

    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IAuditService _audit = Substitute.For<IAuditService>();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly List<EmailMessage> _sent = [];
    private readonly Guid _owner;
    private readonly Guid _admin;
    private readonly Guid _member;
    private readonly Guid _bob;
    private readonly Guid _unconfirmed;
    private readonly FamilyEntity _family;
    private readonly Vault _familyVault;

    public FamilyInvitationHandlersTests()
    {
        _context = _factory.CreateContext();
        _owner = _context.AddUser("owner@example.com");
        _admin = _context.AddUser("admin@example.com");
        _member = _context.AddUser("member@example.com");
        _bob = _context.AddUser("bob@example.com");
        _unconfirmed = _context.AddUser("new@example.com", emailConfirmed: false);
        foreach (var user in new[] { _owner, _admin, _member, _bob, _unconfirmed })
            _context.AddUserKeys(user);
        _family = _context.AddFamily(_owner,
            new VaultSeeding.FamilyPerson(_admin, FamilyRole.Admin),
            new VaultSeeding.FamilyPerson(_member));
        _familyVault = _context.AddFamilyVault(_family.Id, _owner);
        _email.When(e => e.Enqueue(Arg.Any<EmailMessage>())).Do(call => _sent.Add(call.Arg<EmailMessage>()));
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private static T As<T>(T request, Guid user) where T : class
    {
        ((dynamic)request).SetExecutingUser(TestCurrentUser.Create(user));
        return request;
    }

    private async Task<CommandResponse<FamilyInvitationDto>?> InviteAsync(Guid user, string email, FamilyRole role = FamilyRole.Member,
        PlannedVaultDto[]? planned = null, Guid? familyId = null)
    {
        _context.ChangeTracker.Clear();
        return await new CreateFamilyInvitationCommandHandler(_context, new FamilyAccessService(_context), new UpperInvariantLookupNormalizer(),
                _audit, _email, new FrontendConfig { BaseUrl = BaseUrl }, _time)
            .Handle(As(new CreateFamilyInvitationCommand
            {
                FamilyId = familyId ?? _family.Id,
                Invitation = new CreateFamilyInvitationDto { Email = email, Role = role, PlannedVaults = planned ?? [] },
            }, user), CancellationToken.None);
    }

    private async Task RevokeAsync(Guid invitationId)
    {
        _context.ChangeTracker.Clear();
        var response = await new RevokeFamilyInvitationCommandHandler(_context, new FamilyAccessService(_context), _audit, _time)
            .Handle(As(new RevokeFamilyInvitationCommand { FamilyId = _family.Id, InvitationId = invitationId }, _admin), CancellationToken.None);
        Assert.IsTrue(response!.IsValid);
    }

    private async Task<Guid[]> StoredAfterCleanupAsync()
    {
        await new FamilyInvitationCleanupJob(_context, _time).RunAsync(CancellationToken.None);
        return await _context.FamilyInvitations.AsNoTracking().Select(i => i.Id).ToArrayAsync();
    }

    private Task<FamilyInvitationDto[]?> ListedAsync() =>
        new GetFamilyInvitationsQueryHandler(_context, new FamilyAccessService(_context), _time)
            .Handle(As(new GetFamilyInvitationsQuery { FamilyId = _family.Id }, _owner), CancellationToken.None);

    private async Task<CommandResponse?> AnswerAsync(Guid user, Guid invitationId, bool accept = true)
    {
        _context.ChangeTracker.Clear();
        return await new AnswerFamilyInvitationCommandHandler(_context, _audit, _email, _time)
            .Handle(As(new AnswerFamilyInvitationCommand { InvitationId = invitationId, Accept = accept }, user), CancellationToken.None);
    }

    private Task<ReceivedFamilyInvitationDto?> PreviewAsync(Guid user, string token) =>
        new GetFamilyInvitationByTokenQueryHandler(_context, _time)
            .Handle(As(new GetFamilyInvitationByTokenQuery { Token = token }, user), CancellationToken.None);

    private Task<ReceivedFamilyInvitationDto[]> PendingAsync(Guid user) =>
        new GetMyFamilyInvitationsQueryHandler(_context, _time).Handle(As(new GetMyFamilyInvitationsQuery(), user), CancellationToken.None);

    private string LastToken()
    {
        var body = _sent.Last(m => m.Subject.Contains("invited you", StringComparison.Ordinal)).TextBody;
        var beforeToken = BaseUrl + FamilyInvitationTokens.LinkPath + "#token=";
        var start = body.IndexOf(beforeToken, StringComparison.Ordinal) + beforeToken.Length;
        var end = start;
        while (end < body.Length && (char.IsLetterOrDigit(body[end]) || body[end] is '-' or '_'))
            end++;
        return body[start..end];
    }

    [TestMethod]
    public async Task An_invitation_stores_only_the_hash_of_the_token_it_emails()
    {
        var response = await InviteAsync(_owner, " Bob@Example.com ");

        Assert.IsTrue(response!.IsValid);
        var token = LastToken();
        var row = await _context.FamilyInvitations.AsNoTracking().SingleAsync();
        CollectionAssert.AreEqual(SHA256.HashData(WebEncoders.Base64UrlDecode(token)), row.TokenHash);
        Assert.AreEqual("Bob@Example.com", row.Email);
        Assert.AreEqual(_time.GetUtcNow().UtcDateTime.AddDays(7), row.ExpiresAt);
        Assert.AreEqual("bob@example.com".ToUpperInvariant(), row.NormalizedEmail);
        Assert.AreEqual("Bob@Example.com", _sent.Single().To);
        await _audit.Received(1).LogAsync(AuditAction.FamilyInvitationSent, AuditTargetType.Family, _family.Id,
            Arg.Is<FamilyInvitationAuditDetails>(d => d.Role == "Member"), _owner, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Only_the_owner_and_admins_invite_and_outsiders_get_not_found()
    {
        Assert.IsTrue((await InviteAsync(_admin, "bob@example.com", FamilyRole.Admin))!.IsValid);
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => InviteAsync(_member, "bob@example.com"));
        Assert.IsNull(await InviteAsync(_bob, "someone@example.com"));
        Assert.IsNull(await InviteAsync(_owner, "bob@example.com", familyId: Guid.NewGuid()));
    }

    [TestMethod]
    public async Task Inviting_a_member_again_is_refused()
    {
        var response = await InviteAsync(_owner, "MEMBER@example.com");

        Assert.AreEqual(FamilyErrors.AlreadyMember, response!.Errors![nameof(CreateFamilyInvitationDto.Email)].Single());
    }

    [TestMethod]
    public async Task Planned_vaults_must_be_family_vaults_the_inviter_manages()
    {
        var shared = _context.AddVault(_owner);
        var notManaged = _context.AddFamilyVault(_family.Id, _admin);
        PlannedVaultDto Plan(Guid id) => new() { VaultId = id, Permission = VaultPermission.Edit };

        Assert.IsTrue((await InviteAsync(_owner, "bob@example.com", planned: [Plan(_familyVault.Id)]))!.IsValid);
        Assert.IsFalse((await InviteAsync(_owner, "bob@example.com", planned: [Plan(shared.Id)]))!.IsValid);
        Assert.IsFalse((await InviteAsync(_owner, "bob@example.com", planned: [Plan(notManaged.Id)]))!.IsValid);
    }

    [TestMethod]
    public async Task A_new_invitation_to_the_same_address_replaces_the_open_one()
    {
        await InviteAsync(_owner, "bob@example.com");
        var first = LastToken();
        await InviteAsync(_owner, "bob@example.com");

        Assert.AreEqual(FamilyInvitationState.Revoked, (await PreviewAsync(_bob, first))!.State);
        Assert.AreEqual(FamilyInvitationState.Pending, (await PreviewAsync(_bob, LastToken()))!.State);
        Assert.AreEqual(1, (await new GetFamilyInvitationsQueryHandler(_context, new FamilyAccessService(_context), _time)
            .Handle(As(new GetFamilyInvitationsQuery { FamilyId = _family.Id }, _admin), CancellationToken.None))!.Length);
    }

    [TestMethod]
    public async Task The_preview_shows_the_family_and_whether_the_invitation_is_for_the_caller()
    {
        await InviteAsync(_owner, "bob@example.com", FamilyRole.Admin, [new() { VaultId = _familyVault.Id, Permission = VaultPermission.View }]);
        var token = LastToken();

        var forBob = await PreviewAsync(_bob, token);
        var forOther = await PreviewAsync(_member, token);

        Assert.AreEqual("The Testers", forBob!.FamilyName);
        Assert.AreEqual("owner@example.com", forBob.InvitedByName);
        Assert.AreEqual(FamilyRole.Admin, forBob.Role);
        Assert.AreEqual(1, forBob.PlannedVaultCount);
        Assert.AreEqual(3, forBob.FamilyMemberCount);
        Assert.IsTrue(forBob.EmailMatches);
        Assert.IsFalse(forOther!.EmailMatches);
        Assert.IsNull(await PreviewAsync(_bob, WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32))));
        Assert.IsNull(await PreviewAsync(_bob, "not-a-token"));
    }

    [TestMethod]
    public async Task Pending_invitations_are_listed_only_for_the_confirmed_address()
    {
        await InviteAsync(_owner, "bob@example.com");
        await InviteAsync(_owner, "new@example.com");

        Assert.AreEqual("The Testers", (await PendingAsync(_bob)).Single().FamilyName);
        Assert.IsEmpty(await PendingAsync(_unconfirmed));
        Assert.IsEmpty(await PendingAsync(_member));
    }

    [TestMethod]
    public async Task Accepting_needs_the_invited_confirmed_email_and_adds_the_member_with_the_role()
    {
        var invitation = (await InviteAsync(_owner, "bob@example.com", FamilyRole.Admin))!.Result!;
        var forUnconfirmed = (await InviteAsync(_owner, "new@example.com"))!.Result!;

        Assert.IsTrue((await AnswerAsync(_member, invitation.Id))!.Errors!.ContainsKey(FamilyErrors.EmailMismatchKey));
        Assert.IsTrue((await AnswerAsync(_unconfirmed, forUnconfirmed.Id))!.Errors!.ContainsKey(FamilyErrors.EmailNotConfirmedKey));
        Assert.IsNull(await AnswerAsync(_bob, Guid.NewGuid()));

        Assert.IsTrue((await AnswerAsync(_bob, invitation.Id))!.IsValid);

        var row = await _context.FamilyMembers.AsNoTracking().SingleAsync(m => m.UserId == _bob);
        Assert.AreEqual(FamilyRole.Admin, row.Role);
        Assert.AreEqual(FamilyMemberStatus.Accepted, row.Status);
        Assert.AreEqual(_owner, row.InvitedByUserId);
        Assert.IsTrue(_sent.Any(m => m.To == "owner@example.com" && m.Subject.Contains("joined", StringComparison.Ordinal)));
        Assert.IsTrue(_sent.Any(m => m.To == "bob@example.com" && m.Subject.Contains("You joined", StringComparison.Ordinal)));
        await _audit.Received(1).LogAsync(AuditAction.FamilyInvitationAccepted, AuditTargetType.Family, _family.Id,
            Arg.Any<FamilyInvitationAuditDetails>(), _bob, Arg.Any<CancellationToken>());
        Assert.IsTrue((await AnswerAsync(_bob, invitation.Id))!.Errors!.ContainsKey(FamilyErrors.InvitationGoneKey));
    }

    [TestMethod]
    public async Task Expired_revoked_and_declined_invitations_cannot_be_accepted()
    {
        var expiring = (await InviteAsync(_owner, "bob@example.com"))!.Result!;
        _time.Advance(TimeSpan.FromDays(7));
        Assert.IsTrue((await AnswerAsync(_bob, expiring.Id))!.Errors!.ContainsKey(FamilyErrors.InvitationGoneKey));

        var revoked = (await InviteAsync(_owner, "bob@example.com"))!.Result!;
        await RevokeAsync(revoked.Id);
        Assert.IsTrue((await AnswerAsync(_bob, revoked.Id))!.Errors!.ContainsKey(FamilyErrors.InvitationGoneKey));

        var declined = (await InviteAsync(_owner, "bob@example.com"))!.Result!;
        Assert.IsTrue((await AnswerAsync(_bob, declined.Id, accept: false))!.IsValid);
        Assert.IsTrue((await AnswerAsync(_bob, declined.Id))!.Errors!.ContainsKey(FamilyErrors.InvitationGoneKey));
        Assert.IsFalse(await _context.FamilyMembers.AnyAsync(m => m.UserId == _bob));
        Assert.IsTrue(_sent.Any(m => m.To == "owner@example.com" && m.Subject.Contains("declined", StringComparison.Ordinal)));
    }

    [TestMethod]
    public async Task An_invitation_is_listed_and_kept_only_while_it_can_be_accepted()
    {
        var invitation = (await InviteAsync(_owner, "stranger@example.com"))!.Result!;

        _time.Advance(TimeSpan.FromDays(7) - TimeSpan.FromMinutes(1));
        Assert.AreEqual(invitation.Id, (await ListedAsync())!.Single().Id);
        CollectionAssert.AreEqual(new[] { invitation.Id }, await StoredAfterCleanupAsync());

        _time.Advance(TimeSpan.FromMinutes(1));
        Assert.IsEmpty((await ListedAsync())!);
        Assert.IsEmpty(await StoredAfterCleanupAsync());
    }

    [TestMethod]
    public async Task Declined_cancelled_and_replaced_invitations_are_deleted_by_the_next_cleanup()
    {
        var declined = (await InviteAsync(_owner, "bob@example.com"))!.Result!;
        await AnswerAsync(_bob, declined.Id, accept: false);
        var cancelled = (await InviteAsync(_owner, "cancelled@example.com"))!.Result!;
        await RevokeAsync(cancelled.Id);
        await InviteAsync(_owner, "again@example.com");
        var open = (await InviteAsync(_owner, "again@example.com"))!.Result!;

        CollectionAssert.AreEqual(new[] { open.Id }, await StoredAfterCleanupAsync());
    }

    [TestMethod]
    public async Task An_accepted_invitation_is_kept_as_long_as_its_planned_vaults_can_be_given()
    {
        var invitation = (await InviteAsync(_owner, "bob@example.com", planned: [new() { VaultId = _familyVault.Id, Permission = VaultPermission.Edit }]))!.Result!;
        await AnswerAsync(_bob, invitation.Id);
        Task<SentFamilyInvitationDto[]> SentAsync() => new GetSentFamilyInvitationsQueryHandler(_context, _time)
            .Handle(As(new GetSentFamilyInvitationsQuery(), _owner), CancellationToken.None);

        _time.Advance(TimeSpan.FromDays(30) - TimeSpan.FromMinutes(1));
        CollectionAssert.AreEqual(new[] { invitation.Id }, await StoredAfterCleanupAsync());
        Assert.HasCount(1, await SentAsync());

        _time.Advance(TimeSpan.FromMinutes(1));
        Assert.IsEmpty(await SentAsync());
        Assert.IsEmpty(await StoredAfterCleanupAsync());
        Assert.IsTrue(await _context.FamilyMembers.AnyAsync(m => m.UserId == _bob));
    }

    [TestMethod]
    [DataRow(true)]
    [DataRow(false)]
    public async Task An_answer_to_an_invitation_that_is_deleted_meanwhile_is_refused(bool accept)
    {
        var invitation = (await InviteAsync(_owner, "bob@example.com"))!.Result!;
        await using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            other.FamilyInvitations.ExecuteDelete();
        });
        _sent.Clear();

        var response = await new AnswerFamilyInvitationCommandHandler(racing, _audit, _email, _time)
            .Handle(As(new AnswerFamilyInvitationCommand { InvitationId = invitation.Id, Accept = accept }, _bob), CancellationToken.None);

        Assert.IsTrue(response!.Errors!.ContainsKey(FamilyErrors.InvitationGoneKey));
        Assert.IsFalse(await _context.FamilyMembers.AnyAsync(m => m.UserId == _bob));
        Assert.IsEmpty(_sent);
    }

    [TestMethod]
    public async Task A_plain_member_cannot_revoke()
    {
        var invitation = (await InviteAsync(_owner, "bob@example.com"))!.Result!;

        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => new RevokeFamilyInvitationCommandHandler(_context, new FamilyAccessService(_context), _audit, _time)
            .Handle(As(new RevokeFamilyInvitationCommand { FamilyId = _family.Id, InvitationId = invitation.Id }, _member), CancellationToken.None));
    }

    [TestMethod]
    public async Task The_inviter_sees_accepted_invitations_with_planned_vaults()
    {
        var invitation = (await InviteAsync(_owner, "bob@example.com", planned: [new() { VaultId = _familyVault.Id, Permission = VaultPermission.Edit }]))!.Result!;
        await InviteAsync(_owner, "new@example.com");
        await AnswerAsync(_bob, invitation.Id);

        var sent = await new GetSentFamilyInvitationsQueryHandler(_context, _time)
            .Handle(As(new GetSentFamilyInvitationsQuery(), _owner), CancellationToken.None);

        Assert.AreEqual(_bob, sent.Single().AcceptedUserId);
        Assert.AreEqual(VaultPermission.Edit, sent.Single().PlannedVaults.Single().Permission);
        Assert.IsEmpty(await new GetSentFamilyInvitationsQueryHandler(_context, _time)
            .Handle(As(new GetSentFamilyInvitationsQuery(), _admin), CancellationToken.None));
        _time.Advance(TimeSpan.FromDays(31));
        Assert.IsEmpty(await new GetSentFamilyInvitationsQueryHandler(_context, _time)
            .Handle(As(new GetSentFamilyInvitationsQuery(), _owner), CancellationToken.None));
    }

    [TestMethod]
    public async Task Family_co_members_can_read_each_others_public_keys()
    {
        var invited = _context.AddUser("invited@example.com");
        _context.AddUserKeys(invited);
        _context.FamilyMembers.Add(new FamilyMember
        {
            FamilyId = _family.Id,
            UserId = invited,
            Role = FamilyRole.Member,
            Status = FamilyMemberStatus.Invited,
            InvitedByUserId = _owner,
            InvitedAt = _time.GetUtcNow().UtcDateTime,
        });
        await _context.SaveChangesAsync();
        Task<Application.Users.Dto.UserPublicKeysDto?> Keys(Guid caller, Guid target) =>
            new GetUserKeysQueryHandler(_context, _time).Handle(As(new GetUserKeysQuery { UserId = target }, caller), CancellationToken.None);

        Assert.IsNotNull(await Keys(_member, _admin));
        Assert.IsNull(await Keys(_member, invited));
        Assert.IsNull(await Keys(invited, _member));
        Assert.IsNull(await Keys(_bob, _member));
    }
}