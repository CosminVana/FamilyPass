using Microsoft.EntityFrameworkCore;
using NSec.Cryptography;
using NSubstitute;
using System.Security.Cryptography;
using System.Text;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults;
using VanaCosmin.Family.Application.Vaults.Commands.AcceptVaultInvitation;
using VanaCosmin.Family.Application.Vaults.Commands.ConfirmVaultMember;
using VanaCosmin.Family.Application.Vaults.Commands.InviteVaultMember;
using VanaCosmin.Family.Application.Vaults.Commands.LeaveVault;
using VanaCosmin.Family.Application.Vaults.Commands.RemoveVaultMember;
using VanaCosmin.Family.Application.Vaults.Commands.UpdateOwnVaultKey;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Queries.GetVaultMembers;
using VanaCosmin.Family.Application.Vaults.Queries.GetVaults;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Common.Crypto;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Vaults;

[TestClass]
public sealed class VaultMembershipHandlersTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IAuditService _audit = Substitute.For<IAuditService>();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly Key _ownerSigningKey = Key.Create(SignatureAlgorithm.Ed25519);
    private readonly Guid _owner;
    private readonly Guid _editor;
    private readonly Guid _guest;
    private readonly Vault _vault;
    private readonly UserKeys _guestKeys;

    public VaultMembershipHandlersTests()
    {
        _context = _factory.CreateContext();
        _owner = _context.AddUser("owner@example.com");
        _editor = _context.AddUser("editor@example.com");
        _guest = _context.AddUser("guest@example.com");
        var ownerKeys = _context.AddUserKeys(_owner);
        ownerKeys.PublicSigningKey = _ownerSigningKey.PublicKey.Export(KeyBlobFormat.RawPublicKey);
        _context.AddUserKeys(_editor);
        _guestKeys = _context.AddUserKeys(_guest);
        _context.Users.Single(u => u.Id == _owner).DisplayName = "Radu";
        _context.SaveChanges();
        _vault = _context.AddVault(_owner, new VaultSeeding.Member(_editor, VaultPermission.Edit));
    }

    public void Dispose()
    {
        _ownerSigningKey.Dispose();
        _context.Dispose();
        _factory.Dispose();
    }

    private VaultAccessService Access => new(_context, _time);

    private static TCommand As<TCommand>(TCommand command, Guid user) where TCommand : BaseCommand<CommandResponse?>
    {
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return command;
    }

    private Task<CommandResponse<VaultMemberDto>?> InviteAsync(Guid caller, Guid vaultId, Guid invitee, int rosterVersion = 2,
        VaultPermission permission = VaultPermission.View, DateTime? expiresAt = null)
    {
        var command = new InviteVaultMemberCommand
        {
            VaultId = vaultId,
            Invite = new VaultInviteDto
            {
                UserId = invitee,
                Permission = permission,
                ExpiresAt = expiresAt,
                EncryptedRoster = CryptoBlobFactory.Create(512),
                RosterVersion = rosterVersion,
            },
        };
        command.SetExecutingUser(TestCurrentUser.Create(caller));
        return new InviteVaultMemberCommandHandler(_context, Access, _audit, _email, _time).Handle(command, CancellationToken.None);
    }

    private Task<CommandResponse?> AcceptAsync(Guid caller, Guid vaultId) =>
        new AcceptVaultInvitationCommandHandler(_context, _audit, _time)
            .Handle(As(new AcceptVaultInvitationCommand { VaultId = vaultId }, caller), CancellationToken.None);

    private Task<CommandResponse?> LeaveAsync(Guid caller, Guid vaultId) =>
        new LeaveVaultCommandHandler(_context, _audit, _email, _time)
            .Handle(As(new LeaveVaultCommand { VaultId = vaultId }, caller), CancellationToken.None);

    private Task<CommandResponse?> RemoveAsync(Guid caller, Guid userId, VaultRosterDto? roster) =>
        new RemoveVaultMemberCommandHandler(_context, Access, _audit, _email, _time)
            .Handle(As(new RemoveVaultMemberCommand { VaultId = _vault.Id, UserId = userId, Roster = roster }, caller), CancellationToken.None);

    private Task<CommandResponse?> ConfirmAsync(Guid caller, Guid userId, VaultMemberKeyDto key) =>
        new ConfirmVaultMemberCommandHandler(_context, Access, _audit, _email, _time)
            .Handle(As(new ConfirmVaultMemberCommand { VaultId = _vault.Id, UserId = userId, Key = key }, caller), CancellationToken.None);

    private Task<CommandResponse?> RewrapAsync(Guid caller, int keyVersion = 1) =>
        new UpdateOwnVaultKeyCommandHandler(_context, _time).Handle(As(new UpdateOwnVaultKeyCommand
        {
            VaultId = _vault.Id,
            Key = new OwnVaultKeyDto { EncryptedVaultKey = CryptoBlobFactory.WrappedKey(), KeyVersion = keyVersion },
        }, caller), CancellationToken.None);

    private Task<VaultMemberDto[]?> MembersAsync(Guid caller, VaultMemberStatus? status = null)
    {
        var query = new GetVaultMembersQuery { VaultId = _vault.Id, Status = status };
        query.SetExecutingUser(TestCurrentUser.Create(caller));
        return new GetVaultMembersQueryHandler(_context, Access, _time).Handle(query, CancellationToken.None);
    }

    private VaultMemberKeyDto Grant(Guid recipient, byte[] recipientEncPub, int keyVersion = 1, Key? signer = null)
    {
        var sealedKey = RandomNumberGenerator.GetBytes(CryptoBlob.SealedVaultKeyLength);
        var message = SignedMessages.Grant(_vault.Id, keyVersion, recipient, recipientEncPub, sealedKey);
        return new VaultMemberKeyDto
        {
            EncryptedVaultKey = sealedKey,
            KeyVersion = keyVersion,
            GrantSignature = SignatureAlgorithm.Ed25519.Sign(signer ?? _ownerSigningKey, Encoding.UTF8.GetBytes(message)),
        };
    }

    private async Task<VaultMember?> MemberAsync(Guid userId)
    {
        await using var fresh = _factory.CreateContext();
        return await fresh.VaultMembers.AsNoTracking().SingleOrDefaultAsync(m => m.VaultId == _vault.Id && m.UserId == userId);
    }

    private async Task<Vault> VaultAsync()
    {
        await using var fresh = _factory.CreateContext();
        return await fresh.Vaults.AsNoTracking().SingleAsync(v => v.Id == _vault.Id);
    }

    private async Task MakePendingAsync(Guid userId)
    {
        _context.VaultMembers.Add(new VaultMember
        {
            VaultId = _vault.Id,
            UserId = userId,
            Permission = VaultPermission.View,
            Status = VaultMemberStatus.PendingKey,
            InvitedByUserId = _owner,
            KeyVersion = 1,
            WrapType = WrapType.AccountKey,
        });
        await _context.SaveChangesAsync();
    }

    private static bool HasError(CommandResponse? response, string key) => response?.Errors?.ContainsKey(key) == true;

    [TestMethod]
    public async Task A_manager_invites_with_the_next_roster_version()
    {
        var expires = _time.GetUtcNow().UtcDateTime.AddDays(7);

        var response = await InviteAsync(_owner, _vault.Id, _guest, permission: VaultPermission.Edit, expiresAt: expires);

        Assert.IsTrue(response!.IsValid);
        Assert.AreEqual(VaultMemberStatus.Invited, response.Result!.Status);
        Assert.AreEqual("guest@example.com", response.Result.Email);
        var member = await MemberAsync(_guest);
        Assert.AreEqual(VaultMemberStatus.Invited, member!.Status);
        Assert.AreEqual(VaultPermission.Edit, member.Permission);
        Assert.AreEqual(_owner, member.InvitedByUserId);
        Assert.AreEqual(expires, member.ExpiresAt);
        Assert.IsNull(member.EncryptedVaultKey);
        Assert.AreEqual(2, (await VaultAsync()).RosterVersion);
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == "guest@example.com" && m.TextBody.Contains("Radu")));
        await _audit.Received(1).LogAsync(AuditAction.VaultMemberInvited, AuditTargetType.Vault, _vault.Id,
            Arg.Is<VaultMemberAuditDetails>(d => d.MemberUserId == _guest && d.Permission == "Edit"), _owner, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task An_invite_with_a_stale_or_skipped_roster_version_is_a_conflict()
    {
        foreach (var version in new[] { 1, 3 })
        {
            var response = await InviteAsync(_owner, _vault.Id, _guest, rosterVersion: version);
            Assert.IsTrue(HasError(response, VaultErrors.ConflictKey), $"Roster version {version}");
        }

        Assert.IsNull(await MemberAsync(_guest));
        Assert.AreEqual(1, (await VaultAsync()).RosterVersion);
    }

    [TestMethod]
    public async Task Existing_members_unknown_users_and_past_expiry_are_refused()
    {
        Assert.IsTrue(HasError(await InviteAsync(_owner, _vault.Id, _editor), nameof(VaultInviteDto.UserId)));
        Assert.IsTrue(HasError(await InviteAsync(_owner, _vault.Id, Guid.NewGuid()), nameof(VaultInviteDto.UserId)));
        var noKeys = _context.AddUser("nokeys@example.com");
        Assert.IsTrue(HasError(await InviteAsync(_owner, _vault.Id, noKeys), nameof(VaultInviteDto.UserId)));
        Assert.IsTrue(HasError(await InviteAsync(_owner, _vault.Id, _guest, expiresAt: _time.GetUtcNow().UtcDateTime),
            nameof(VaultInviteDto.ExpiresAt)));

        Assert.AreEqual(1, (await VaultAsync()).RosterVersion);
        _email.DidNotReceiveWithAnyArgs().Enqueue(default!);
    }

    [TestMethod]
    public async Task A_personal_vault_is_never_shared()
    {
        var personal = new Vault
        {
            Id = Guid.NewGuid(),
            Type = VaultType.Personal,
            OwnerUserId = _owner,
            EncryptedMetadata = CryptoBlobFactory.Create(256),
            EncryptedRoster = CryptoBlobFactory.Create(256),
            RosterVersion = 1,
            CurrentKeyVersion = 1,
        };
        _context.Vaults.Add(personal);
        _context.VaultMembers.Add(new VaultMember { VaultId = personal.Id, UserId = _owner, Permission = VaultPermission.Manage, Status = VaultMemberStatus.Active, InvitedByUserId = _owner, KeyVersion = 1, WrapType = WrapType.AccountKey, EncryptedVaultKey = CryptoBlobFactory.WrappedKey() });
        await _context.SaveChangesAsync();

        var response = await InviteAsync(_owner, personal.Id, _guest);

        Assert.AreEqual(VaultErrors.PersonalNotShared, response!.Errors![nameof(VaultInviteDto.UserId)].Single());
    }

    [TestMethod]
    public async Task Only_managers_invite()
    {
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => InviteAsync(_editor, _vault.Id, _guest));
        Assert.IsNull(await InviteAsync(_guest, _vault.Id, _editor));
    }

    [TestMethod]
    public async Task The_invitee_sees_who_invited_them_and_accepts()
    {
        await InviteAsync(_owner, _vault.Id, _guest);

        var query = new GetVaultsQuery();
        query.SetExecutingUser(TestCurrentUser.Create(_guest));
        var invitation = (await new GetVaultsQueryHandler(_context, new FamilyAccessService(_context), _time).Handle(query, CancellationToken.None))!.Single();
        Assert.AreEqual(VaultMemberStatus.Invited, invitation.Membership.Status);
        Assert.AreEqual("Radu", invitation.Membership.InvitedByName);
        Assert.AreEqual("Radu", invitation.OwnerName);

        var accepted = await AcceptAsync(_guest, _vault.Id);

        Assert.IsTrue(accepted!.IsValid);
        Assert.AreEqual(VaultMemberStatus.PendingKey, (await MemberAsync(_guest))!.Status);
        await _audit.Received(1).LogAsync(AuditAction.VaultInvitationAccepted, AuditTargetType.Vault, _vault.Id,
            Arg.Any<VaultMemberAuditDetails>(), _guest, Arg.Any<CancellationToken>());
        Assert.IsTrue(HasError(await AcceptAsync(_guest, _vault.Id), nameof(AcceptVaultInvitationCommand.VaultId)), "Accepting twice");
        Assert.IsTrue(HasError(await AcceptAsync(_editor, _vault.Id), nameof(AcceptVaultInvitationCommand.VaultId)), "An active member");
        Assert.IsNull(await AcceptAsync(_guest, Guid.NewGuid()));
    }

    [TestMethod]
    public async Task An_expired_invitation_cant_be_accepted()
    {
        await InviteAsync(_owner, _vault.Id, _guest, expiresAt: _time.GetUtcNow().UtcDateTime.AddHours(1));
        _time.Advance(TimeSpan.FromHours(1));

        Assert.IsNull(await AcceptAsync(_guest, _vault.Id));
    }

    [TestMethod]
    public async Task An_unanswered_invitation_is_open_for_seven_days_only()
    {
        await InviteAsync(_owner, _vault.Id, _guest);
        async Task<int> ListedAsync()
        {
            var query = new GetVaultsQuery();
            query.SetExecutingUser(TestCurrentUser.Create(_guest));
            return (await new GetVaultsQueryHandler(_context, new FamilyAccessService(_context), _time).Handle(query, CancellationToken.None))!.Length;
        }

        _time.Advance(TimeSpan.FromDays(7) - TimeSpan.FromMinutes(1));
        Assert.AreEqual(1, await ListedAsync());

        _time.Advance(TimeSpan.FromMinutes(1));
        Assert.AreEqual(0, await ListedAsync());
        Assert.IsNull(await AcceptAsync(_guest, _vault.Id));
        Assert.AreEqual(VaultMemberStatus.Invited, (await MemberAsync(_guest))!.Status);
    }

    [TestMethod]
    public async Task An_accepted_invitation_stays_open_while_it_waits_for_the_key()
    {
        await InviteAsync(_owner, _vault.Id, _guest);
        _time.Advance(TimeSpan.FromDays(6));
        await AcceptAsync(_guest, _vault.Id);
        _time.Advance(TimeSpan.FromDays(6));

        var query = new GetVaultsQuery();
        query.SetExecutingUser(TestCurrentUser.Create(_guest));
        var listed = await new GetVaultsQueryHandler(_context, new FamilyAccessService(_context), _time).Handle(query, CancellationToken.None);

        Assert.AreEqual(VaultMemberStatus.PendingKey, listed!.Single().Membership.Status);
    }

    [TestMethod]
    public async Task The_invitee_declines_and_the_row_is_gone()
    {
        await InviteAsync(_owner, _vault.Id, _guest);

        var response = await LeaveAsync(_guest, _vault.Id);

        Assert.IsTrue(response!.IsValid);
        Assert.IsNull(await MemberAsync(_guest));
        await _audit.Received(1).LogAsync(AuditAction.VaultInvitationDeclined, AuditTargetType.Vault, _vault.Id,
            Arg.Any<VaultMemberAuditDetails>(), _guest, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task A_manager_cancels_an_invitation_with_the_roster_without_the_invitee()
    {
        await InviteAsync(_owner, _vault.Id, _guest);

        Assert.IsTrue(HasError(await RemoveAsync(_owner, _guest, null), nameof(VaultRosterDto.EncryptedRoster)));
        Assert.IsTrue(HasError(await RemoveAsync(_owner, _guest, new VaultRosterDto { EncryptedRoster = CryptoBlobFactory.Create(256), RosterVersion = 2 }), VaultErrors.ConflictKey));
        var response = await RemoveAsync(_owner, _guest, new VaultRosterDto { EncryptedRoster = CryptoBlobFactory.Create(256), RosterVersion = 3 });

        Assert.IsTrue(response!.IsValid);
        Assert.IsNull(await MemberAsync(_guest));
        Assert.AreEqual(3, (await VaultAsync()).RosterVersion);
        await _audit.Received(1).LogAsync(AuditAction.VaultInvitationCancelled, AuditTargetType.Vault, _vault.Id,
            Arg.Is<VaultMemberAuditDetails>(d => d.MemberUserId == _guest), _owner, Arg.Any<CancellationToken>());
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => RemoveAsync(_editor, _owner, null));
        Assert.IsNull(await RemoveAsync(_owner, Guid.NewGuid(), null));
    }

    [TestMethod]
    public async Task A_manager_lists_the_members_waiting_for_the_key_with_their_public_keys()
    {
        await MakePendingAsync(_guest);

        var pending = await MembersAsync(_owner, VaultMemberStatus.PendingKey);

        var member = pending!.Single();
        Assert.AreEqual(_guest, member.UserId);
        CollectionAssert.AreEqual(_guestKeys.PublicEncryptionKey, member.Keys!.PublicEncryptionKey);
        CollectionAssert.AreEqual(_guestKeys.PublicKeySignature, member.Keys.PublicKeySignature);
        Assert.IsTrue((await MembersAsync(_owner))!.All(m => m.Keys is null), "The plain list has no keys.");
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => MembersAsync(_editor, VaultMemberStatus.PendingKey));

        var query = new GetVaultsQuery();
        query.SetExecutingUser(TestCurrentUser.Create(_owner));
        Assert.AreEqual(1, (await new GetVaultsQueryHandler(_context, new FamilyAccessService(_context), _time).Handle(query, CancellationToken.None))!.Single().PendingKeyCount);
    }

    [TestMethod]
    public async Task A_valid_grant_makes_the_member_active_with_a_sealed_key()
    {
        await MakePendingAsync(_guest);
        var grant = Grant(_guest, _guestKeys.PublicEncryptionKey);

        var response = await ConfirmAsync(_owner, _guest, grant);

        Assert.IsTrue(response!.IsValid);
        var member = await MemberAsync(_guest);
        Assert.AreEqual(VaultMemberStatus.Active, member!.Status);
        Assert.AreEqual(WrapType.SealedBox, member.WrapType);
        CollectionAssert.AreEqual(grant.EncryptedVaultKey, member.EncryptedVaultKey);
        CollectionAssert.AreEqual(grant.GrantSignature, member.GrantSignature);
        Assert.AreEqual(_owner, member.GrantedByUserId);
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == "guest@example.com"));
        await _audit.Received(1).LogAsync(AuditAction.VaultMemberConfirmed, AuditTargetType.Vault, _vault.Id,
            Arg.Is<VaultMemberAuditDetails>(d => d.MemberUserId == _guest), _owner, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task A_grant_with_a_bad_signature_is_refused()
    {
        await MakePendingAsync(_guest);
        using var other = Key.Create(SignatureAlgorithm.Ed25519);

        var otherSigner = await ConfirmAsync(_owner, _guest, Grant(_guest, _guestKeys.PublicEncryptionKey, signer: other));
        var otherRecipientKey = await ConfirmAsync(_owner, _guest, Grant(_guest, RandomNumberGenerator.GetBytes(32)));
        var tampered = Grant(_guest, _guestKeys.PublicEncryptionKey);
        tampered.EncryptedVaultKey[0] ^= 1;
        var tamperedSealed = await ConfirmAsync(_owner, _guest, tampered);

        foreach (var response in new[] { otherSigner, otherRecipientKey, tamperedSealed })
            Assert.IsTrue(HasError(response, nameof(VaultMemberKeyDto.GrantSignature)));
        Assert.AreEqual(VaultMemberStatus.PendingKey, (await MemberAsync(_guest))!.Status);
        _email.DidNotReceiveWithAnyArgs().Enqueue(default!);
    }

    [TestMethod]
    public async Task Confirming_needs_a_pending_member_and_the_current_key_version()
    {
        await InviteAsync(_owner, _vault.Id, _guest);
        Assert.IsTrue(HasError(await ConfirmAsync(_owner, _guest, Grant(_guest, _guestKeys.PublicEncryptionKey)), nameof(ConfirmVaultMemberCommand.UserId)));

        await AcceptAsync(_guest, _vault.Id);
        Assert.IsTrue(HasError(await ConfirmAsync(_owner, _guest, Grant(_guest, _guestKeys.PublicEncryptionKey, keyVersion: 2)), nameof(VaultMemberKeyDto.KeyVersion)));
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => ConfirmAsync(_editor, _guest, Grant(_guest, _guestKeys.PublicEncryptionKey)));
        Assert.IsNull(await ConfirmAsync(_owner, Guid.NewGuid(), Grant(_guest, _guestKeys.PublicEncryptionKey)));
    }

    [TestMethod]
    public async Task The_recipient_rewraps_the_key_under_their_account_key()
    {
        await MakePendingAsync(_guest);
        await ConfirmAsync(_owner, _guest, Grant(_guest, _guestKeys.PublicEncryptionKey));

        Assert.IsTrue(HasError(await RewrapAsync(_guest, keyVersion: 2), nameof(OwnVaultKeyDto.KeyVersion)));
        var response = await RewrapAsync(_guest);

        Assert.IsTrue(response!.IsValid);
        var member = await MemberAsync(_guest);
        Assert.AreEqual(WrapType.AccountKey, member!.WrapType);
        Assert.AreEqual(CryptoBlob.WrappedKeyLength, member.EncryptedVaultKey!.Length);
        Assert.IsNull(member.GrantedByUserId);
        Assert.IsNull(member.GrantSignature);
    }

    [TestMethod]
    public async Task Only_active_members_rewrap()
    {
        await InviteAsync(_owner, _vault.Id, _guest);

        Assert.IsTrue(HasError(await RewrapAsync(_guest), nameof(UpdateOwnVaultKeyCommand.VaultId)));
        Assert.IsNull(await RewrapAsync(_context.AddUser("x@example.com")));
    }
}