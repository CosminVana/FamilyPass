using Microsoft.EntityFrameworkCore;
using NSec.Cryptography;
using NSubstitute;
using System.Security.Cryptography;
using System.Text;
using VanaCosmin.Family.Application.Account.Services;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Email;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults;
using VanaCosmin.Family.Application.Vaults.Commands.LeaveVault;
using VanaCosmin.Family.Application.Vaults.Commands.RemoveVaultMember;
using VanaCosmin.Family.Application.Vaults.Commands.RotateVault;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Queries.GetVaultRotation;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Common.Crypto;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Vaults;

[TestClass]
public sealed class VaultRemovalAndRotationTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IAuditService _audit = Substitute.For<IAuditService>();
    private readonly IEmailService _email = Substitute.For<IEmailService>();
    private readonly Key _ownerSigningKey = Key.Create(SignatureAlgorithm.Ed25519);
    private readonly Guid _owner;
    private readonly Guid _editor;
    private readonly Guid _viewer;
    private readonly Vault _vault;
    private readonly Item _item;
    private readonly Item _trashed;
    private readonly Folder _folder;

    public VaultRemovalAndRotationTests()
    {
        _context = _factory.CreateContext();
        _owner = _context.AddUser("owner@example.com");
        _editor = _context.AddUser("editor@example.com");
        _viewer = _context.AddUser("viewer@example.com");
        _context.AddUserKeys(_owner).PublicSigningKey = _ownerSigningKey.PublicKey.Export(KeyBlobFormat.RawPublicKey);
        _context.AddUserKeys(_editor);
        _context.AddUserKeys(_viewer);
        _context.Users.Single(u => u.Id == _viewer).DisplayName = "Dan";
        _context.SaveChanges();
        _vault = _context.AddVault(_owner,
            new VaultSeeding.Member(_editor, VaultPermission.Manage),
            new VaultSeeding.Member(_viewer, VaultPermission.View));
        _folder = _context.AddFolder(_vault.Id);
        _item = AddItem(revisions: 2);
        _trashed = AddItem(revisions: 0, deletedAt: _time.GetUtcNow().UtcDateTime);
        _context.UserItemPreferences.Add(new UserItemPreference { UserId = _viewer, ItemId = _item.Id, IsFavorite = true });
        _context.SaveChanges();
        _context.ChangeTracker.Clear();
    }

    public void Dispose()
    {
        _ownerSigningKey.Dispose();
        _context.Dispose();
        _factory.Dispose();
    }

    private Item AddItem(int revisions, DateTime? deletedAt = null)
    {
        var now = _time.GetUtcNow().UtcDateTime;
        var item = new Item
        {
            Id = Guid.NewGuid(),
            VaultId = _vault.Id,
            EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
            ItemKeyVaultKeyVersion = 1,
            EncryptedPayload = CryptoBlobFactory.Create(256),
            Revision = revisions + 1,
            CreatedByUserId = _owner,
            UpdatedByUserId = _owner,
            CreatedAt = now,
            UpdatedAt = now,
            DeletedAt = deletedAt,
            Revisions = [.. Enumerable.Range(1, revisions).Select(r => new ItemRevision
            {
                Revision = r,
                EncryptedPayload = CryptoBlobFactory.Create(200),
                CreatedByUserId = _owner,
                CreatedAt = now,
            })],
        };
        _context.Items.Add(item);
        _context.SaveChanges();
        return item;
    }

    private VaultAccessService Access => new(_context, _time);

    private static TCommand As<TCommand>(TCommand command, Guid user) where TCommand : BaseCommand<CommandResponse?>
    {
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return command;
    }

    private Task<CommandResponse?> RemoveAsync(Guid caller, Guid userId, VaultRosterDto? roster = null) =>
        new RemoveVaultMemberCommandHandler(_context, Access, _audit, _email, _time)
            .Handle(As(new RemoveVaultMemberCommand { VaultId = _vault.Id, UserId = userId, Roster = roster }, caller), CancellationToken.None);

    private Task<CommandResponse?> LeaveAsync(Guid caller, VaultHandOverDto? handOver = null, ApplicationDbContext? context = null) =>
        new LeaveVaultCommandHandler(context ?? _context, _audit, _email, _time)
            .Handle(As(new LeaveVaultCommand { VaultId = _vault.Id, HandOver = handOver }, caller), CancellationToken.None);

    private VaultHandOverDto HandOverTo(Guid newOwner) => new()
    {
        NewOwnerUserId = newOwner,
        EncryptedMetadata = CryptoBlobFactory.Create(200),
        KeyVersion = 1,
        RowVersion = _context.Vaults.AsNoTracking().Single(v => v.Id == _vault.Id).RowVersion,
    };

    private void ChangeMember(Guid userId, Action<VaultMember> change)
    {
        using var context = _factory.CreateContext();
        change(context.VaultMembers.Single(m => m.VaultId == _vault.Id && m.UserId == userId));
        context.SaveChanges();
    }

    private void LeaveRotationPending()
    {
        using var context = _factory.CreateContext();
        context.Vaults.Single(v => v.Id == _vault.Id).RotationPending = true;
        context.SaveChanges();
    }

    private void InAnotherRequest(Func<ApplicationDbContext, Task<CommandResponse?>> request)
    {
        using var context = _factory.CreateContext();
        Assert.IsTrue(request(context).GetAwaiter().GetResult()!.IsValid);
    }

    private Task<CommandResponse?> RotateAsync(VaultRotationDto dto, Guid? caller = null, ApplicationDbContext? context = null)
    {
        context ??= _context;
        return new RotateVaultCommandHandler(context, new VaultAccessService(context, _time), _audit, _email, _time)
            .Handle(As(new RotateVaultCommand { VaultId = _vault.Id, Rotation = dto }, caller ?? _owner), CancellationToken.None);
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

    private VaultRotationMemberDto Sealed(Guid recipient, int keyVersion = 2)
    {
        var encPub = _context.UserKeys.AsNoTracking().Single(k => k.UserId == recipient).PublicEncryptionKey;
        var sealedKey = RandomNumberGenerator.GetBytes(CryptoBlob.SealedVaultKeyLength);
        var message = SignedMessages.Grant(_vault.Id, keyVersion, recipient, encPub, sealedKey);
        return new VaultRotationMemberDto
        {
            UserId = recipient,
            WrapType = WrapType.SealedBox,
            EncryptedVaultKey = sealedKey,
            GrantSignature = SignatureAlgorithm.Ed25519.Sign(_ownerSigningKey, Encoding.UTF8.GetBytes(message)),
        };
    }

    private static VaultRotationItemDto Entry(Item item, params int[] revisions) => new()
    {
        Id = item.Id,
        Revision = item.Revision,
        EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
        EncryptedPayload = CryptoBlobFactory.Create(300),
        Revisions = [.. revisions.Select(r => new VaultRotationRevisionDto { Revision = r, EncryptedPayload = CryptoBlobFactory.Create(300) })],
    };

    private VaultRotationDto Rotation() => new()
    {
        ExpectedKeyVersion = 1,
        NewKeyVersion = 2,
        EncryptedMetadata = CryptoBlobFactory.Create(200),
        EncryptedRoster = CryptoBlobFactory.Create(400),
        RosterVersion = 2,
        Members =
        [
            new VaultRotationMemberDto { UserId = _owner, WrapType = WrapType.AccountKey, EncryptedVaultKey = CryptoBlobFactory.WrappedKey() },
            Sealed(_editor),
        ],
        Items = [Entry(_item, 1, 2), Entry(_trashed)],
        Folders = [new VaultRotationFolderDto { Id = _folder.Id, EncryptedName = CryptoBlobFactory.Create(100) }],
    };

    private static bool IsConflict(CommandResponse? response) => response!.Errors!.ContainsKey(VaultErrors.ConflictKey);

    [TestMethod]
    public async Task Removing_a_member_ends_access_at_once_flags_rotation_drops_favorites_and_notifies_managers()
    {
        var response = await RemoveAsync(_owner, _viewer);

        Assert.IsTrue(response!.IsValid);
        Assert.IsNull(await MemberAsync(_viewer));
        Assert.IsTrue((await VaultAsync()).RotationPending);
        Assert.AreEqual(1, (await VaultAsync()).RosterVersion, "the roster comes with the rotation");
        await using var fresh = _factory.CreateContext();
        Assert.IsFalse(await fresh.UserItemPreferences.AnyAsync(p => p.UserId == _viewer));
        await _audit.Received(1).LogAsync(AuditAction.VaultMemberRemoved, AuditTargetType.Vault, _vault.Id,
            new VaultMemberAuditDetails(_viewer, "View"), _owner, Arg.Any<CancellationToken>());
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == "editor@example.com" && m.TextBody.Contains("Dan")));
        _email.DidNotReceive().Enqueue(Arg.Is<EmailMessage>(m => m.To == "owner@example.com"));
    }

    [TestMethod]
    public async Task Removing_a_member_saves_the_roster_that_comes_with_it()
    {
        var roster = new VaultRosterDto { EncryptedRoster = CryptoBlobFactory.Create(400), RosterVersion = 2 };

        Assert.IsTrue((await RemoveAsync(_owner, _viewer, roster))!.IsValid);

        var vault = await VaultAsync();
        Assert.AreEqual((2, true), (vault.RosterVersion, vault.RotationPending));
        CollectionAssert.AreEqual(roster.EncryptedRoster, vault.EncryptedRoster);
        Assert.IsNull(await MemberAsync(_viewer));
    }

    [TestMethod]
    public async Task Removing_a_member_with_an_outdated_roster_is_a_conflict_that_changes_nothing()
    {
        var roster = new VaultRosterDto { EncryptedRoster = CryptoBlobFactory.Create(400), RosterVersion = 3 };

        Assert.IsTrue(IsConflict(await RemoveAsync(_owner, _viewer, roster)));

        Assert.AreEqual(1, (await VaultAsync()).RosterVersion);
        Assert.IsNotNull(await MemberAsync(_viewer));
    }

    [TestMethod]
    public async Task Removing_someone_waiting_for_the_key_needs_no_rotation()
    {
        var pending = _context.AddUser("pending@example.com");
        _context.VaultMembers.Add(new VaultMember
        {
            VaultId = _vault.Id,
            UserId = pending,
            Permission = VaultPermission.View,
            Status = VaultMemberStatus.PendingKey,
            InvitedByUserId = _owner,
            KeyVersion = 1,
            CreatedAt = _time.GetUtcNow().UtcDateTime,
        });
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();

        Assert.IsTrue((await RemoveAsync(_owner, pending))!.IsValid);

        Assert.IsFalse((await VaultAsync()).RotationPending);
    }

    [TestMethod]
    public async Task Managers_remove_others_but_not_themselves_and_not_the_last_manager()
    {
        Assert.AreEqual(VaultErrors.UseLeave, (await RemoveAsync(_owner, _owner))!.Errors!.Values.Single().Single());
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => RemoveAsync(_viewer, _editor));

        Assert.IsTrue((await RemoveAsync(_owner, _editor))!.IsValid);
        _context.ChangeTracker.Clear();
        Assert.IsTrue((await LeaveAsync(_viewer))!.IsValid);
    }

    [TestMethod]
    public async Task Another_manager_cannot_remove_the_owner()
    {
        var response = await RemoveAsync(_editor, _owner, new VaultRosterDto { EncryptedRoster = CryptoBlobFactory.Create(400), RosterVersion = 2 });

        Assert.AreEqual(VaultErrors.OwnerStays, response!.Errors!.Values.Single().Single());
        Assert.IsNotNull(await MemberAsync(_owner));
        Assert.AreEqual(1, (await VaultAsync()).RosterVersion);
    }

    [TestMethod]
    public async Task The_owner_cannot_leave_without_a_new_owner_even_when_nobody_else_is_left()
    {
        var withOthers = await LeaveAsync(_owner);
        Assert.IsTrue((await RemoveAsync(_owner, _editor))!.IsValid);
        Assert.IsTrue((await RemoveAsync(_owner, _viewer))!.IsValid);
        _context.ChangeTracker.Clear();
        var alone = await LeaveAsync(_owner);

        Assert.AreEqual(VaultErrors.OwnerHandsOver, withOthers!.Errors!.Values.Single().Single());
        Assert.AreEqual(VaultErrors.OwnerHandsOver, alone!.Errors!.Values.Single().Single());
        Assert.IsNotNull(await MemberAsync(_owner));
    }

    [TestMethod]
    public async Task The_owner_leaves_and_hands_the_vault_over_in_one_step()
    {
        var handOver = HandOverTo(_editor);

        Assert.IsTrue((await LeaveAsync(_owner, handOver))!.IsValid);

        var vault = await VaultAsync();
        Assert.AreEqual(((Guid?)_editor, true, 1), (vault.OwnerUserId, vault.RotationPending, vault.RosterVersion));
        CollectionAssert.AreEqual(handOver.EncryptedMetadata, vault.EncryptedMetadata);
        Assert.IsNull(await MemberAsync(_owner));
        await _audit.Received(1).LogAsync(AuditAction.VaultOwnershipTransferred, AuditTargetType.Vault, _vault.Id,
            new VaultMemberAuditDetails(_editor, "Manage"), _owner, Arg.Any<CancellationToken>());
        await _audit.Received(1).LogAsync(AuditAction.VaultLeft, AuditTargetType.Vault, _vault.Id,
            Arg.Any<VaultMemberAuditDetails>(), _owner, Arg.Any<CancellationToken>());
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == "editor@example.com" && m.Subject.Contains("owner")));
        Assert.IsEmpty((await AccountDeletionBlockers.LoadAsync(_context, _owner, _time.GetUtcNow().UtcDateTime, CancellationToken.None)).OwnedVaultIds);
    }

    [TestMethod]
    [DataRow("viewer")]
    [DataRow("self")]
    [DataRow("stranger")]
    [DataRow("editing")]
    [DataRow("ending")]
    [DataRow("waiting for the key")]
    public async Task Only_another_active_manager_without_an_end_date_takes_the_vault_over(string who)
    {
        var newOwner = who switch
        {
            "viewer" => _viewer,
            "self" => _owner,
            "stranger" => _context.AddUser("stranger@example.com"),
            _ => _editor,
        };
        if (who == "editing")
            ChangeMember(_editor, m => m.Permission = VaultPermission.Edit);
        if (who == "ending")
            ChangeMember(_editor, m => m.ExpiresAt = _time.GetUtcNow().UtcDateTime.AddDays(1));
        if (who == "waiting for the key")
            ChangeMember(_editor, m => m.Status = VaultMemberStatus.PendingKey);

        var response = await LeaveAsync(_owner, HandOverTo(newOwner));

        Assert.AreEqual(VaultErrors.NewOwner, response!.Errors![nameof(VaultHandOverDto.NewOwnerUserId)].Single());
        await AssertNothingHandedOverAsync();
    }

    [TestMethod]
    public async Task Only_the_owner_hands_the_vault_over()
    {
        var response = await LeaveAsync(_viewer, HandOverTo(_editor));

        Assert.AreEqual(VaultErrors.NotOwner, response!.Errors!.Values.Single().Single());
        Assert.IsNotNull(await MemberAsync(_viewer));
        await AssertNothingHandedOverAsync();
    }

    [TestMethod]
    public async Task Handing_over_an_outdated_vault_is_a_conflict()
    {
        var current = HandOverTo(_editor);

        Assert.IsTrue(IsConflict(await LeaveAsync(_owner, current with { RowVersion = CryptoBlobFactory.Create(48)[..8] })));
        Assert.IsTrue(IsConflict(await LeaveAsync(_owner, current with { KeyVersion = 2 })));

        await AssertNothingHandedOverAsync();
    }

    [TestMethod]
    public async Task A_vault_is_not_handed_to_someone_who_leaves_at_the_same_moment()
    {
        LeaveRotationPending();
        await using var racing = new RacingContext(_factory.Options, () => InAnotherRequest(context => LeaveAsync(_editor, context: context)));

        Assert.IsTrue(IsConflict(await LeaveAsync(_owner, HandOverTo(_editor), racing)));

        await AssertNothingHandedOverAsync();
    }

    [TestMethod]
    public async Task Someone_who_was_just_made_the_owner_does_not_leave_without_handing_over()
    {
        LeaveRotationPending();
        await using var racing = new RacingContext(_factory.Options, () => InAnotherRequest(context => LeaveAsync(_owner, HandOverTo(_editor), context)));

        Assert.IsTrue(IsConflict(await LeaveAsync(_editor, context: racing)));

        Assert.AreEqual(_editor, (await VaultAsync()).OwnerUserId);
        Assert.IsNotNull(await MemberAsync(_editor));
    }

    private async Task AssertNothingHandedOverAsync()
    {
        var vault = await VaultAsync();
        Assert.AreEqual(_owner, vault.OwnerUserId);
        CollectionAssert.AreEqual(_vault.EncryptedMetadata, vault.EncryptedMetadata);
        Assert.IsNotNull(await MemberAsync(_owner));
    }

    [TestMethod]
    public async Task A_member_who_leaves_is_gone_and_managers_must_finish_the_removal()
    {
        var response = await LeaveAsync(_viewer);

        Assert.IsTrue(response!.IsValid);
        Assert.IsNull(await MemberAsync(_viewer));
        Assert.IsTrue((await VaultAsync()).RotationPending);
        await _audit.Received(1).LogAsync(AuditAction.VaultLeft, AuditTargetType.Vault, _vault.Id,
            Arg.Any<VaultMemberAuditDetails>(), _viewer, Arg.Any<CancellationToken>());
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == "owner@example.com"));
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == "editor@example.com"));
    }

    [TestMethod]
    public async Task A_complete_rotation_replaces_every_key_and_blob_in_one_go()
    {
        await RemoveAsync(_owner, _viewer);
        _context.ChangeTracker.Clear();
        var dto = Rotation();

        var response = await RotateAsync(dto);

        Assert.IsTrue(response!.IsValid, string.Join(", ", response.Errors?.SelectMany(e => e.Value) ?? []));
        var vault = await VaultAsync();
        Assert.AreEqual(2, vault.CurrentKeyVersion);
        Assert.AreEqual(2, vault.RosterVersion);
        Assert.IsFalse(vault.RotationPending);
        CollectionAssert.AreEqual(dto.EncryptedMetadata, vault.EncryptedMetadata);
        await using var fresh = _factory.CreateContext();
        var owner = await fresh.VaultMembers.SingleAsync(m => m.VaultId == _vault.Id && m.UserId == _owner);
        var editor = await fresh.VaultMembers.SingleAsync(m => m.VaultId == _vault.Id && m.UserId == _editor);
        Assert.AreEqual((2, WrapType.AccountKey, (Guid?)null), (owner.KeyVersion, owner.WrapType, owner.GrantedByUserId));
        Assert.AreEqual((2, WrapType.SealedBox, (Guid?)_owner), (editor.KeyVersion, editor.WrapType, editor.GrantedByUserId));
        var item = await fresh.Items.Include(i => i.Revisions).SingleAsync(i => i.Id == _item.Id);
        Assert.AreEqual(2, item.ItemKeyVaultKeyVersion);
        CollectionAssert.AreEqual(dto.Items[0].EncryptedItemKey, item.EncryptedItemKey);
        CollectionAssert.AreEqual(dto.Items[0].EncryptedPayload, item.EncryptedPayload);
        CollectionAssert.AreEqual(dto.Items[0].Revisions[1].EncryptedPayload, item.Revisions.Single(r => r.Revision == 2).EncryptedPayload);
        Assert.AreEqual(2, (await fresh.Items.SingleAsync(i => i.Id == _trashed.Id)).ItemKeyVaultKeyVersion);
        Assert.AreEqual(2, (await fresh.Folders.SingleAsync(f => f.Id == _folder.Id)).KeyVersion);
        await _audit.Received(1).LogAsync(AuditAction.VaultKeyRotated, AuditTargetType.Vault, _vault.Id,
            new VaultRotationAuditDetails(2, 2, 2), _owner, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task A_rotation_emails_the_other_members_but_not_the_manager_or_the_removed_member()
    {
        await RemoveAsync(_owner, _viewer);
        _context.ChangeTracker.Clear();
        _email.ClearReceivedCalls();

        var response = await RotateAsync(Rotation());

        Assert.IsTrue(response!.IsValid);
        _email.Received(1).Enqueue(Arg.Is<EmailMessage>(m => m.To == "editor@example.com" && m.Subject.EndsWith("A shared vault got a new key")));
        _email.DidNotReceive().Enqueue(Arg.Is<EmailMessage>(m => m.To == "owner@example.com"));
        _email.DidNotReceive().Enqueue(Arg.Is<EmailMessage>(m => m.To == "viewer@example.com"));
    }

    [TestMethod]
    public async Task An_incomplete_rotation_is_a_conflict_and_changes_nothing()
    {
        await RemoveAsync(_owner, _viewer);
        _context.ChangeTracker.Clear();
        var complete = Rotation();
        VaultRotationDto[] incomplete =
        [
            complete with { Items = [complete.Items[0]] },
            complete with { Items = [Entry(_item, 1), complete.Items[1]] },
            complete with { Items = [Entry(_item, 1, 2, 3), complete.Items[1]] },
            complete with { Items = [complete.Items[0] with { Revision = 2 }, complete.Items[1]] },
            complete with { Items = [.. complete.Items, complete.Items[0]] },
            complete with { Members = [complete.Members[0]] },
            complete with { Members = [.. complete.Members, Sealed(_viewer)] },
            complete with { Folders = [] },
            complete with { ExpectedKeyVersion = 2, NewKeyVersion = 3 },
            complete with { RosterVersion = 3 },
        ];

        foreach (var dto in incomplete)
        {
            Assert.IsTrue(IsConflict(await RotateAsync(dto)));
            _context.ChangeTracker.Clear();
        }

        var vault = await VaultAsync();
        Assert.AreEqual((1, 1, true), (vault.CurrentKeyVersion, vault.RosterVersion, vault.RotationPending)); _email.DidNotReceive().Enqueue(Arg.Is<EmailMessage>(m => m.Subject.EndsWith("A shared vault got a new key")));
    }

    [TestMethod]
    public async Task Copies_for_others_need_a_valid_grant_and_the_own_copy_a_wrapped_key()
    {
        await RemoveAsync(_owner, _viewer);
        _context.ChangeTracker.Clear();
        var complete = Rotation();
        var forged = complete.Members[1] with { GrantSignature = RandomNumberGenerator.GetBytes(64) };
        var wrongVersion = Sealed(_editor, keyVersion: 1);
        var ownSealed = complete.Members[0] with { WrapType = WrapType.SealedBox };

        foreach (var members in new[] { new[] { complete.Members[0], forged }, [complete.Members[0], wrongVersion], [ownSealed, complete.Members[1]] })
        {
            var response = await RotateAsync(complete with { Members = members });
            Assert.AreEqual(VaultErrors.RotationWrap, response!.Errors!.Values.Single().Single());
            _context.ChangeTracker.Clear();
        }

        Assert.AreEqual(1, (await VaultAsync()).CurrentKeyVersion);
    }

    [TestMethod]
    public async Task An_item_edited_during_the_rotation_makes_it_fail_as_a_whole()
    {
        await RemoveAsync(_owner, _viewer);
        _context.ChangeTracker.Clear();
        var dto = Rotation();
        await using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            other.Items.Single(i => i.Id == _item.Id).EncryptedPayload = CryptoBlobFactory.Create(310);
            other.SaveChanges();
        });

        var response = await RotateAsync(dto, context: racing);

        Assert.IsTrue(IsConflict(response));
        var vault = await VaultAsync();
        Assert.AreEqual(1, vault.CurrentKeyVersion);
        await using var fresh = _factory.CreateContext();
        Assert.AreEqual(1, (await fresh.Folders.SingleAsync(f => f.Id == _folder.Id)).KeyVersion);
    }

    [TestMethod]
    public async Task Only_managers_rotate_and_read_the_snapshot()
    {
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => RotateAsync(Rotation(), _viewer));

        var query = new GetVaultRotationQuery { VaultId = _vault.Id };
        query.SetExecutingUser(TestCurrentUser.Create(_viewer));
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() =>
            new GetVaultRotationQueryHandler(_context, Access, _time).Handle(query, CancellationToken.None));
    }

    [TestMethod]
    public async Task The_snapshot_holds_every_item_with_the_trash_revisions_folders_and_members()
    {
        var query = new GetVaultRotationQuery { VaultId = _vault.Id };
        query.SetExecutingUser(TestCurrentUser.Create(_owner));

        var snapshot = await new GetVaultRotationQueryHandler(_context, Access, _time).Handle(query, CancellationToken.None);

        Assert.AreEqual(1, snapshot!.CurrentKeyVersion);
        CollectionAssert.AreEquivalent(new[] { _item.Id, _trashed.Id }, snapshot.Items.Select(i => i.Id).ToArray());
        CollectionAssert.AreEqual(new[] { 1, 2 }, snapshot.Items.Single(i => i.Id == _item.Id).Revisions.Select(r => r.Revision).ToArray());
        Assert.IsNotNull(snapshot.Items.Single(i => i.Id == _trashed.Id).DeletedAt);
        Assert.AreEqual(_folder.Id, snapshot.Folders.Single().Id);
        CollectionAssert.AreEquivalent(new[] { _owner, _editor, _viewer }, snapshot.Members.Select(m => m.UserId).ToArray());
    }

    [TestMethod]
    public async Task Expired_members_are_dropped_by_the_rotation_and_need_no_copy()
    {
        await RemoveAsync(_owner, _viewer);
        var guest = _context.AddUser("guest@example.com");
        _context.AddUserKeys(guest);
        _context.VaultMembers.Add(new VaultMember
        {
            VaultId = _vault.Id,
            UserId = guest,
            Permission = VaultPermission.View,
            Status = VaultMemberStatus.Active,
            InvitedByUserId = _owner,
            KeyVersion = 1,
            WrapType = WrapType.AccountKey,
            EncryptedVaultKey = CryptoBlobFactory.WrappedKey(),
            ExpiresAt = _time.GetUtcNow().UtcDateTime.AddMinutes(-1),
            CreatedAt = _time.GetUtcNow().UtcDateTime,
        });
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();

        Assert.IsTrue((await RotateAsync(Rotation()))!.IsValid);

        Assert.IsNull(await MemberAsync(guest));
    }
}