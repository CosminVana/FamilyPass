using Microsoft.EntityFrameworkCore;
using NSubstitute;
using VanaCosmin.Family.Application.Items.Commands.PurgeItem;
using VanaCosmin.Family.Application.Items.Commands.SetItemFavorite;
using VanaCosmin.Family.Application.Items.Commands.UpdateItem;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Items.Maintenance;
using VanaCosmin.Family.Application.Items.Queries.GetItem;
using VanaCosmin.Family.Application.Items.Queries.GetItems;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Items;

[TestClass]
public sealed class FavoriteHandlersTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IAuditService _audit = Substitute.For<IAuditService>();
    private readonly ItemsConfig _config = new();
    private readonly Guid _owner;
    private readonly Guid _viewer;
    private readonly Guid _pending;
    private readonly Guid _expired;
    private readonly Guid _stranger;
    private readonly Vault _vault;
    private readonly Vault _otherVault;

    public FavoriteHandlersTests()
    {
        _context = _factory.CreateContext();
        _owner = _context.AddUser("owner@example.com");
        _viewer = _context.AddUser("viewer@example.com");
        _pending = _context.AddUser("pending@example.com");
        _expired = _context.AddUser("expired@example.com");
        _stranger = _context.AddUser("stranger@example.com");
        _vault = _context.AddVault(_owner,
            new VaultSeeding.Member(_viewer, VaultPermission.View),
            new VaultSeeding.Member(_pending, VaultPermission.Edit, VaultMemberStatus.PendingKey),
            new VaultSeeding.Member(_expired, VaultPermission.Edit, ExpiresAt: _time.GetUtcNow().UtcDateTime.AddDays(-1)));
        _otherVault = _context.AddVault(_stranger);
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private async Task<Item> SeedAsync(Vault? vault = null, DateTime? deletedAt = null)
    {
        var item = new Item
        {
            Id = Guid.NewGuid(),
            VaultId = (vault ?? _vault).Id,
            EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
            ItemKeyVaultKeyVersion = 1,
            EncryptedPayload = CryptoBlobFactory.Create(256),
            Revision = 1,
            CreatedByUserId = _owner,
            UpdatedByUserId = _owner,
            CreatedAt = _time.GetUtcNow().UtcDateTime.AddDays(-100),
            UpdatedAt = _time.GetUtcNow().UtcDateTime.AddDays(-100),
            DeletedAt = deletedAt,
        };
        _context.Items.Add(item);
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();
        return item;
    }

    private Task<CommandResponse?> SetAsync(Guid user, Guid vaultId, Guid id, bool isFavorite, ApplicationDbContext? context = null)
    {
        context ??= _context;
        var command = new SetItemFavoriteCommand { VaultId = vaultId, Id = id, IsFavorite = isFavorite };
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return new SetItemFavoriteCommandHandler(context, new VaultAccessService(context, _time)).Handle(command, CancellationToken.None);
    }

    private async Task SetOkAsync(Guid user, Guid id, bool isFavorite)
    {
        var response = await SetAsync(user, _vault.Id, id, isFavorite);
        Assert.IsNotNull(response);
        Assert.IsTrue(response.IsValid);
        _context.ChangeTracker.Clear();
    }

    private async Task<ItemDto[]> ListAsync(Guid user, bool deleted = false)
    {
        var query = new GetItemsQuery { VaultId = _vault.Id, Deleted = deleted };
        query.SetExecutingUser(TestCurrentUser.Create(user));
        var result = await new GetItemsQueryHandler(_context, new VaultAccessService(_context, _time), _config).Handle(query, CancellationToken.None);
        Assert.IsNotNull(result);
        return result;
    }

    private async Task<ItemDto> GetAsync(Guid user, Guid id)
    {
        var query = new GetItemQuery { VaultId = _vault.Id, Id = id };
        query.SetExecutingUser(TestCurrentUser.Create(user));
        var result = await new GetItemQueryHandler(_context, new VaultAccessService(_context, _time), _config).Handle(query, CancellationToken.None);
        Assert.IsNotNull(result);
        return result;
    }

    private Task<int> RowsAsync() => _context.UserItemPreferences.CountAsync();

    private Task<CommandResponse<ItemDto>?> UpdateAsync(Guid user, ItemDto current, byte[]? rowVersion = null)
    {
        var command = new UpdateItemCommand
        {
            VaultId = _vault.Id,
            Id = current.Id,
            Item = new ItemUpdateDto
            {
                EncryptedPayload = CryptoBlobFactory.Create(256),
                Revision = current.Revision + 1,
                RowVersion = rowVersion ?? current.RowVersion,
            },
        };
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return new UpdateItemCommandHandler(_context, new VaultAccessService(_context, _time), _audit, _config, _time).Handle(command, CancellationToken.None);
    }

    [TestMethod]
    public async Task Sets_and_unsets_a_favorite()
    {
        var item = await SeedAsync();

        await SetOkAsync(_owner, item.Id, true);
        Assert.IsTrue((await GetAsync(_owner, item.Id)).IsFavorite);
        var row = await _context.UserItemPreferences.AsNoTracking().SingleAsync();
        Assert.AreEqual((_owner, item.Id, true), (row.UserId, row.ItemId, row.IsFavorite));

        await SetOkAsync(_owner, item.Id, false);
        Assert.IsFalse((await GetAsync(_owner, item.Id)).IsFavorite);
        Assert.AreEqual(0, await RowsAsync(), "unsetting removes the row: it holds no other setting");
    }

    [TestMethod]
    public async Task Setting_the_value_it_already_has_changes_nothing()
    {
        var item = await SeedAsync();

        await SetOkAsync(_owner, item.Id, false);
        Assert.AreEqual(0, await RowsAsync());

        await SetOkAsync(_owner, item.Id, true);
        await SetOkAsync(_owner, item.Id, true);
        Assert.AreEqual(1, await RowsAsync());
    }

    [TestMethod]
    public async Task Favorites_are_per_user_also_in_a_shared_vault()
    {
        var mine = await SeedAsync();
        var theirs = await SeedAsync();

        await SetOkAsync(_owner, mine.Id, true);
        await SetOkAsync(_viewer, theirs.Id, true);

        var ownerList = await ListAsync(_owner);
        var viewerList = await ListAsync(_viewer);
        Assert.IsTrue(ownerList.Single(i => i.Id == mine.Id).IsFavorite);
        Assert.IsFalse(ownerList.Single(i => i.Id == theirs.Id).IsFavorite, "another member's favorite isn't the owner's");
        Assert.IsFalse(viewerList.Single(i => i.Id == mine.Id).IsFavorite);
        Assert.IsTrue(viewerList.Single(i => i.Id == theirs.Id).IsFavorite);
        Assert.IsFalse((await GetAsync(_viewer, mine.Id)).IsFavorite);

        await SetOkAsync(_viewer, mine.Id, true);
        await SetOkAsync(_owner, mine.Id, false);
        Assert.IsTrue((await GetAsync(_viewer, mine.Id)).IsFavorite, "unsetting one's own favorite leaves the other member's");
    }

    [TestMethod]
    public async Task The_list_marks_favorites_in_the_trash_too()
    {
        var trashed = await SeedAsync(deletedAt: _time.GetUtcNow().UtcDateTime.AddDays(-1));
        await SetOkAsync(_owner, trashed.Id, true);

        Assert.IsTrue((await ListAsync(_owner, deleted: true)).Single().IsFavorite);
        Assert.AreEqual(0, (await ListAsync(_owner)).Length);
    }

    [TestMethod]
    public async Task A_viewer_may_mark_favorites()
    {
        var item = await SeedAsync();

        await SetOkAsync(_viewer, item.Id, true);

        Assert.IsTrue((await GetAsync(_viewer, item.Id)).IsFavorite);
    }

    [TestMethod]
    public async Task Non_members_and_items_outside_the_vault_get_404()
    {
        var item = await SeedAsync();
        var elsewhere = await SeedAsync(_otherVault);

        Assert.IsNull(await SetAsync(_stranger, _vault.Id, item.Id, true), "not a member");
        Assert.IsNull(await SetAsync(_pending, _vault.Id, item.Id, true), "membership not active yet");
        Assert.IsNull(await SetAsync(_expired, _vault.Id, item.Id, true), "membership expired");
        Assert.IsNull(await SetAsync(_owner, _vault.Id, elsewhere.Id, true), "the item is in another vault");
        Assert.IsNull(await SetAsync(_owner, _vault.Id, Guid.NewGuid(), true), "no such item");
        Assert.AreEqual(0, await RowsAsync());
    }

    [TestMethod]
    public async Task An_edit_returns_the_item_with_the_editors_favorite()
    {
        var item = await SeedAsync();
        await SetOkAsync(_owner, item.Id, true);
        var current = await GetAsync(_owner, item.Id);

        var stale = await UpdateAsync(_owner, current, rowVersion: [1, 2, 3, 4, 5, 6, 7, 8]);
        Assert.IsTrue(stale!.Result!.IsFavorite, "the conflict's current version keeps the star");

        var saved = await UpdateAsync(_owner, current);
        Assert.IsTrue(saved!.IsValid);
        Assert.IsTrue(saved.Result!.IsFavorite);
    }

    [TestMethod]
    public async Task Favoriting_at_the_same_moment_in_two_places_succeeds_once()
    {
        var item = await SeedAsync();
        using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            other.UserItemPreferences.Add(new UserItemPreference { UserId = _owner, ItemId = item.Id, IsFavorite = true });
            other.SaveChanges();
        });

        var response = await SetAsync(_owner, _vault.Id, item.Id, true, racing);

        Assert.IsTrue(response!.IsValid);
        Assert.AreEqual(1, await RowsAsync());
    }

    [TestMethod]
    public async Task Purging_a_trashed_item_deletes_its_favorites()
    {
        var item = await SeedAsync(deletedAt: _time.GetUtcNow().UtcDateTime.AddDays(-1));
        var kept = await SeedAsync();
        await SetOkAsync(_owner, item.Id, true);
        await SetOkAsync(_viewer, item.Id, true);
        await SetOkAsync(_owner, kept.Id, true);

        var command = new PurgeItemCommand { VaultId = _vault.Id, Id = item.Id };
        command.SetExecutingUser(TestCurrentUser.Create(_owner));
        var response = await new PurgeItemCommandHandler(_context, new VaultAccessService(_context, _time), _audit).Handle(command, CancellationToken.None);

        Assert.IsTrue(response!.IsValid);
        var left = await _context.UserItemPreferences.AsNoTracking().Select(p => p.ItemId).ToArrayAsync();
        CollectionAssert.AreEqual(new[] { kept.Id }, left);
    }

    [TestMethod]
    public async Task The_purge_job_deletes_the_favorites_of_the_items_it_purges()
    {
        var old = await SeedAsync(deletedAt: _time.GetUtcNow().UtcDateTime.AddDays(-40));
        var recent = await SeedAsync(deletedAt: _time.GetUtcNow().UtcDateTime.AddDays(-1));
        await SetOkAsync(_owner, old.Id, true);
        await SetOkAsync(_viewer, old.Id, true);
        await SetOkAsync(_owner, recent.Id, true);

        Assert.AreEqual(1, await new TrashPurgeJob(_context, _config, _time).PurgeAsync(CancellationToken.None));

        var left = await _context.UserItemPreferences.AsNoTracking().Select(p => p.ItemId).ToArrayAsync();
        CollectionAssert.AreEqual(new[] { recent.Id }, left);
    }

    [TestMethod]
    public async Task Deleting_the_vault_deletes_the_favorites_of_its_items()
    {
        var item = await SeedAsync();
        await SetOkAsync(_viewer, item.Id, true);

        await _context.Vaults.Where(v => v.Id == _vault.Id).ExecuteDeleteAsync();

        Assert.AreEqual(0, await RowsAsync());
    }
}