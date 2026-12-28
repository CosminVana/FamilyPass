using Microsoft.EntityFrameworkCore;
using NSubstitute;
using VanaCosmin.Family.Application.Items.Commands.EmptyTrash;
using VanaCosmin.Family.Application.Items.Commands.PurgeItem;
using VanaCosmin.Family.Application.Items.Commands.RestoreItem;
using VanaCosmin.Family.Application.Items.Commands.TrashItem;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Items.Maintenance;
using VanaCosmin.Family.Application.Items.Queries.GetItems;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Items;

[TestClass]
public sealed class TrashHandlersTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IAuditService _audit = Substitute.For<IAuditService>();
    private readonly ItemsConfig _config = new();
    private readonly Guid _owner;
    private readonly Guid _editor;
    private readonly Guid _viewer;
    private readonly Guid _stranger;
    private readonly Vault _vault;
    private readonly Vault _otherVault;

    public TrashHandlersTests()
    {
        _context = _factory.CreateContext();
        _owner = _context.AddUser("owner@example.com");
        _editor = _context.AddUser("editor@example.com");
        _viewer = _context.AddUser("viewer@example.com");
        _stranger = _context.AddUser("stranger@example.com");
        _vault = _context.AddVault(_owner,
            new VaultSeeding.Member(_editor, VaultPermission.Edit),
            new VaultSeeding.Member(_viewer, VaultPermission.View));
        _otherVault = _context.AddVault(_stranger);
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private VaultAccessService Access => new(_context, _time);

    private async Task<Item> SeedAsync(Vault? vault = null, DateTime? deletedAt = null, int revisions = 0)
    {
        var item = new Item
        {
            Id = Guid.NewGuid(),
            VaultId = (vault ?? _vault).Id,
            EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
            ItemKeyVaultKeyVersion = 1,
            EncryptedPayload = CryptoBlobFactory.Create(256),
            Revision = revisions + 1,
            CreatedByUserId = _editor,
            UpdatedByUserId = _editor,
            CreatedAt = _time.GetUtcNow().UtcDateTime.AddDays(-100),
            UpdatedAt = _time.GetUtcNow().UtcDateTime.AddDays(-50),
            DeletedAt = deletedAt,
        };
        for (var revision = 1; revision <= revisions; revision++)
            item.Revisions.Add(new ItemRevision
            {
                ItemId = item.Id,
                Revision = revision,
                EncryptedPayload = CryptoBlobFactory.Create(256),
                CreatedByUserId = _editor,
                CreatedAt = item.UpdatedAt,
            });
        _context.Items.Add(item);
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();
        return item;
    }

    private Task<CommandResponse?> TrashAsync(Guid user, Guid vaultId, Guid id)
    {
        var command = new TrashItemCommand { VaultId = vaultId, Id = id };
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return new TrashItemCommandHandler(_context, Access, _audit, _time).Handle(command, CancellationToken.None);
    }

    private Task<CommandResponse?> RestoreAsync(Guid user, Guid vaultId, Guid id)
    {
        var command = new RestoreItemCommand { VaultId = vaultId, Id = id };
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return new RestoreItemCommandHandler(_context, Access, _audit).Handle(command, CancellationToken.None);
    }

    private Task<CommandResponse?> PurgeAsync(Guid user, Guid vaultId, Guid id)
    {
        var command = new PurgeItemCommand { VaultId = vaultId, Id = id };
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return new PurgeItemCommandHandler(_context, Access, _audit).Handle(command, CancellationToken.None);
    }

    private Task<CommandResponse?> EmptyAsync(Guid user, Guid vaultId)
    {
        var command = new EmptyTrashCommand { VaultId = vaultId, Deleted = true };
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return new EmptyTrashCommandHandler(_context, Access, _audit).Handle(command, CancellationToken.None);
    }

    [TestMethod]
    public async Task Emptying_the_trash_deletes_only_trashed_items_of_that_vault_with_their_history()
    {
        var deletedAt = _time.GetUtcNow().UtcDateTime.AddDays(-1);
        var first = await SeedAsync(deletedAt: deletedAt, revisions: 2);
        var second = await SeedAsync(deletedAt: deletedAt);
        var live = await SeedAsync(revisions: 1);
        var elsewhere = await SeedAsync(_otherVault, deletedAt: deletedAt);
        _context.UserItemPreferences.Add(new UserItemPreference { UserId = _editor, ItemId = first.Id, IsFavorite = true });
        await _context.SaveChangesAsync();

        var response = await EmptyAsync(_editor, _vault.Id);

        Assert.IsTrue(response!.IsValid);
        var remaining = await _context.Items.AsNoTracking().Select(i => i.Id).ToListAsync();
        CollectionAssert.AreEquivalent(new[] { live.Id, elsewhere.Id }, remaining);
        Assert.AreEqual(1, await _context.ItemRevisions.CountAsync(), "only the live item's history is left");
        Assert.AreEqual(0, await _context.UserItemPreferences.CountAsync());
        await _audit.Received(1).LogAsync(AuditAction.ItemPurged, AuditTargetType.Item, first.Id,
            Arg.Any<ItemAuditDetails>(), _editor, Arg.Any<CancellationToken>());
        await _audit.Received(1).LogAsync(AuditAction.ItemPurged, AuditTargetType.Item, second.Id,
            Arg.Any<ItemAuditDetails>(), _editor, Arg.Any<CancellationToken>());
        await _audit.DidNotReceive().LogAsync(AuditAction.ItemPurged, AuditTargetType.Item, live.Id,
            Arg.Any<IAuditDetails>(), Arg.Any<Guid?>(), Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Emptying_an_empty_trash_changes_nothing()
    {
        var live = await SeedAsync();

        Assert.IsTrue((await EmptyAsync(_owner, _vault.Id))!.IsValid);

        Assert.AreEqual(live.Id, (await StoredAsync(live.Id)).Id);
    }

    [TestMethod]
    public async Task Emptying_the_trash_needs_edit_and_membership()
    {
        var trashed = await SeedAsync(deletedAt: _time.GetUtcNow().UtcDateTime);

        await Assert.ThrowsAsync<ForbiddenException>(() => EmptyAsync(_viewer, _vault.Id));
        Assert.IsNull(await EmptyAsync(_stranger, _vault.Id));
        Assert.IsNotNull(await StoredAsync(trashed.Id));
    }

    [TestMethod]
    public async Task Emptying_without_naming_the_trash_is_refused()
    {
        var validator = new EmptyTrashCommandValidator();

        var refused = await validator.ValidateAsync(new EmptyTrashCommand { VaultId = Guid.NewGuid(), Deleted = false });
        var accepted = await validator.ValidateAsync(new EmptyTrashCommand { VaultId = Guid.NewGuid(), Deleted = true });

        Assert.IsTrue(refused.Errors.Any(e => e.PropertyName == nameof(EmptyTrashCommand.Deleted)));
        Assert.IsTrue(accepted.IsValid);
    }

    private async Task<Item> StoredAsync(Guid id) => await _context.Items.AsNoTracking().SingleAsync(i => i.Id == id);

    [TestMethod]
    public async Task Trashing_sets_only_the_deletion_time_and_audits_it()
    {
        var item = await SeedAsync(revisions: 2);

        var response = await TrashAsync(_editor, _vault.Id, item.Id);

        Assert.IsTrue(response!.IsValid);
        var stored = await StoredAsync(item.Id);
        Assert.AreEqual(_time.GetUtcNow().UtcDateTime, stored.DeletedAt);
        Assert.AreEqual(item.UpdatedAt, stored.UpdatedAt, "trashing isn't an edit: the history keeps its times");
        Assert.AreEqual(item.Revision, stored.Revision);
        CollectionAssert.AreEqual(item.EncryptedPayload, stored.EncryptedPayload);
        Assert.AreEqual(2, await _context.ItemRevisions.CountAsync());
        await _audit.Received(1).LogAsync(AuditAction.ItemTrashed, AuditTargetType.Item, item.Id,
            Arg.Is<IAuditDetails?>(d => d is ItemAuditDetails && ((ItemAuditDetails)d).VaultId == _vault.Id),
            _editor, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Trashing_an_item_that_is_already_in_the_trash_changes_nothing()
    {
        var deletedAt = _time.GetUtcNow().UtcDateTime.AddDays(-3);
        var item = await SeedAsync(deletedAt: deletedAt);

        var response = await TrashAsync(_editor, _vault.Id, item.Id);

        Assert.IsTrue(response!.IsValid);
        Assert.AreEqual(deletedAt, (await StoredAsync(item.Id)).DeletedAt, "the 30 days don't start again");
        await _audit.DidNotReceiveWithAnyArgs().LogAsync(default, default, default, default, default, default);
    }

    [TestMethod]
    public async Task Restoring_puts_the_item_back_unchanged_and_audits_it()
    {
        var item = await SeedAsync(deletedAt: _time.GetUtcNow().UtcDateTime.AddDays(-3), revisions: 1);

        var response = await RestoreAsync(_editor, _vault.Id, item.Id);

        Assert.IsTrue(response!.IsValid);
        var stored = await StoredAsync(item.Id);
        Assert.IsNull(stored.DeletedAt);
        Assert.AreEqual(item.UpdatedAt, stored.UpdatedAt);
        Assert.AreEqual(item.Revision, stored.Revision);
        CollectionAssert.AreEqual(item.EncryptedPayload, stored.EncryptedPayload);
        CollectionAssert.AreEqual(item.EncryptedItemKey, stored.EncryptedItemKey);
        await _audit.Received(1).LogAsync(AuditAction.ItemRestored, AuditTargetType.Item, item.Id,
            Arg.Any<IAuditDetails?>(), _editor, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Restoring_an_item_that_is_not_in_the_trash_changes_nothing()
    {
        var item = await SeedAsync();

        var response = await RestoreAsync(_editor, _vault.Id, item.Id);

        Assert.IsTrue(response!.IsValid);
        await _audit.DidNotReceiveWithAnyArgs().LogAsync(default, default, default, default, default, default);
    }

    [TestMethod]
    public async Task Purging_deletes_a_trashed_item_with_its_history_and_audits_it()
    {
        var item = await SeedAsync(deletedAt: _time.GetUtcNow().UtcDateTime, revisions: 3);
        var other = await SeedAsync(revisions: 1);

        var response = await PurgeAsync(_editor, _vault.Id, item.Id);

        Assert.IsTrue(response!.IsValid);
        CollectionAssert.AreEqual(new[] { other.Id }, await _context.Items.Select(i => i.Id).ToArrayAsync());
        Assert.AreEqual(1, await _context.ItemRevisions.CountAsync(), "only the other item's history is left");
        await _audit.Received(1).LogAsync(AuditAction.ItemPurged, AuditTargetType.Item, item.Id,
            Arg.Any<IAuditDetails?>(), _editor, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Purging_is_only_allowed_for_an_item_in_the_trash()
    {
        var item = await SeedAsync();

        var response = await PurgeAsync(_editor, _vault.Id, item.Id);

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors.ContainsKey(nameof(Item.DeletedAt)));
        Assert.AreEqual(1, await _context.Items.CountAsync());
        await _audit.DidNotReceiveWithAnyArgs().LogAsync(default, default, default, default, default, default);
    }

    [TestMethod]
    public async Task A_viewer_cannot_trash_restore_or_purge()
    {
        var live = await SeedAsync();
        var trashed = await SeedAsync(deletedAt: _time.GetUtcNow().UtcDateTime);

        await Assert.ThrowsAsync<ForbiddenException>(() => TrashAsync(_viewer, _vault.Id, live.Id));
        await Assert.ThrowsAsync<ForbiddenException>(() => RestoreAsync(_viewer, _vault.Id, trashed.Id));
        await Assert.ThrowsAsync<ForbiddenException>(() => PurgeAsync(_viewer, _vault.Id, trashed.Id));

        Assert.IsNull((await StoredAsync(live.Id)).DeletedAt);
        Assert.IsNotNull((await StoredAsync(trashed.Id)).DeletedAt);
    }

    [TestMethod]
    public async Task A_non_member_or_a_wrong_vault_or_item_gets_not_found()
    {
        var item = await SeedAsync(deletedAt: _time.GetUtcNow().UtcDateTime);

        Assert.IsNull(await TrashAsync(_stranger, _vault.Id, item.Id));
        Assert.IsNull(await RestoreAsync(_stranger, _vault.Id, item.Id));
        Assert.IsNull(await PurgeAsync(_stranger, _vault.Id, item.Id));
        Assert.IsNull(await RestoreAsync(_stranger, _otherVault.Id, item.Id), "the item isn't in that vault");
        Assert.IsNull(await RestoreAsync(_owner, _otherVault.Id, item.Id), "the owner isn't a member of that vault");
        Assert.IsNull(await PurgeAsync(_owner, _vault.Id, Guid.NewGuid()));
        Assert.AreEqual(1, await _context.Items.CountAsync());
        Assert.IsNotNull((await StoredAsync(item.Id)).DeletedAt);
    }

    [TestMethod]
    public async Task A_member_whose_access_expired_gets_not_found()
    {
        var expiring = _context.AddUser("expiring@example.com");
        var vault = _context.AddVault(_owner, new VaultSeeding.Member(expiring, VaultPermission.Edit, ExpiresAt: _time.GetUtcNow().UtcDateTime.AddDays(1)));
        var item = await SeedAsync(vault);
        _time.Advance(TimeSpan.FromDays(1));

        Assert.IsNull(await TrashAsync(expiring, vault.Id, item.Id));
    }

    [TestMethod]
    public async Task The_trash_list_says_when_each_item_is_deleted_for_good()
    {
        var deletedAt = _time.GetUtcNow().UtcDateTime.AddDays(-10);
        var trashed = await SeedAsync(deletedAt: deletedAt);
        var live = await SeedAsync();
        _config.TrashRetentionDays = 30;
        var query = new GetItemsQuery { VaultId = _vault.Id, Deleted = true };
        query.SetExecutingUser(TestCurrentUser.Create(_viewer));
        var liveQuery = new GetItemsQuery { VaultId = _vault.Id };
        liveQuery.SetExecutingUser(TestCurrentUser.Create(_viewer));
        var handler = new GetItemsQueryHandler(_context, Access, _config);

        var trash = (await handler.Handle(query, CancellationToken.None))!;
        var items = (await handler.Handle(liveQuery, CancellationToken.None))!;

        CollectionAssert.AreEqual(new[] { trashed.Id }, trash.Select(i => i.Id).ToArray());
        Assert.AreEqual(deletedAt.AddDays(30), trash[0].PurgeAt);
        CollectionAssert.AreEqual(new[] { live.Id }, items.Select(i => i.Id).ToArray());
        Assert.IsNull(items[0].PurgeAt);
    }

    [TestMethod]
    public async Task Trashing_records_who_and_restoring_clears_it()
    {
        var item = await SeedAsync();

        await TrashAsync(_editor, _vault.Id, item.Id);
        Assert.AreEqual(_editor, (await StoredAsync(item.Id)).DeletedByUserId);

        await RestoreAsync(_owner, _vault.Id, item.Id);
        var restored = await StoredAsync(item.Id);
        Assert.IsNull(restored.DeletedAt);
        Assert.IsNull(restored.DeletedByUserId);

        _time.Advance(TimeSpan.FromHours(1));
        await TrashAsync(_owner, _vault.Id, item.Id);
        var again = await StoredAsync(item.Id);
        Assert.AreEqual(_owner, again.DeletedByUserId);
        Assert.AreEqual(_time.GetUtcNow().UtcDateTime, again.DeletedAt);
    }

    [TestMethod]
    public async Task Trashing_twice_keeps_the_first_person_and_time()
    {
        var item = await SeedAsync();
        await TrashAsync(_editor, _vault.Id, item.Id);
        var first = await StoredAsync(item.Id);

        _time.Advance(TimeSpan.FromHours(1));
        await TrashAsync(_owner, _vault.Id, item.Id);

        var stored = await StoredAsync(item.Id);
        Assert.AreEqual(_editor, stored.DeletedByUserId);
        Assert.AreEqual(first.DeletedAt, stored.DeletedAt);
    }

    [TestMethod]
    public void The_dto_carries_who_deleted_it_only_while_it_is_in_the_trash()
    {
        var item = new Item
        {
            Id = Guid.NewGuid(),
            VaultId = _vault.Id,
            EncryptedItemKey = [],
            EncryptedPayload = [],
            DeletedAt = _time.GetUtcNow().UtcDateTime,
            DeletedByUserId = _editor,
        };

        Assert.AreEqual(_editor, ItemDto.From(item).DeletedByUserId);
        Assert.IsNull(ItemDto.From(new Item { Id = item.Id, EncryptedItemKey = [], EncryptedPayload = [], DeletedByUserId = _editor }).DeletedByUserId);
    }

    [TestMethod]
    public async Task The_purge_job_deletes_only_items_trashed_longer_ago_than_the_retention_period()
    {
        var now = _time.GetUtcNow().UtcDateTime;
        var old = await SeedAsync(deletedAt: now.AddDays(-31), revisions: 2);
        var older = await SeedAsync(_otherVault, deletedAt: now.AddDays(-400));
        var recent = await SeedAsync(deletedAt: now.AddDays(-29), revisions: 1);
        var live = await SeedAsync();
        var untouched = await SeedAsync(revisions: 1);

        var purged = await new TrashPurgeJob(_context, _config, _time).PurgeAsync(CancellationToken.None);

        Assert.AreEqual(2, purged);
        var left = await _context.Items.Select(i => i.Id).ToArrayAsync();
        CollectionAssert.AreEquivalent(new[] { recent.Id, live.Id, untouched.Id }, left);
        Assert.AreEqual(2, await _context.ItemRevisions.CountAsync(), "the purged items' history goes with them");
        Assert.IsFalse(left.Contains(old.Id) || left.Contains(older.Id));
    }

    [TestMethod]
    public async Task The_purge_job_follows_the_clock_and_the_configured_retention()
    {
        var item = await SeedAsync(deletedAt: _time.GetUtcNow().UtcDateTime);
        var job = new TrashPurgeJob(_context, _config, _time);

        Assert.AreEqual(0, await job.PurgeAsync(CancellationToken.None));
        _time.Advance(TimeSpan.FromDays(30));
        Assert.AreEqual(0, await job.PurgeAsync(CancellationToken.None), "exactly 30 days is still restorable");
        _time.Advance(TimeSpan.FromMinutes(1));
        Assert.AreEqual(1, await job.PurgeAsync(CancellationToken.None));
        Assert.AreEqual(0, await _context.Items.CountAsync(i => i.Id == item.Id));
    }

    [TestMethod]
    public async Task The_purge_job_runs_as_a_maintenance_job_without_a_user()
    {
        await SeedAsync(deletedAt: _time.GetUtcNow().UtcDateTime.AddDays(-40));
        var job = new TrashPurgeJob(_context, _config, _time);

        await job.RunAsync(CancellationToken.None);

        Assert.AreEqual(0, await _context.Items.CountAsync());
        Assert.AreEqual("Trash purge", job.Name);
    }
}