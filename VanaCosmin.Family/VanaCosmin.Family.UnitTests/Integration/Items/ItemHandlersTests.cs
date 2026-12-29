using Microsoft.EntityFrameworkCore;
using NSubstitute;
using VanaCosmin.Family.Application.Items;
using VanaCosmin.Family.Application.Items.Commands.CreateItem;
using VanaCosmin.Family.Application.Items.Commands.UpdateItem;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Items.Queries.GetItem;
using VanaCosmin.Family.Application.Items.Queries.GetItemRevisions;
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
public sealed class ItemHandlersTests : IDisposable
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

    public ItemHandlersTests()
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

    private static ItemWriteDto NewItem(int keyVersion = 1) => new()
    {
        Id = Guid.NewGuid(),
        EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
        ItemKeyVaultKeyVersion = keyVersion,
        EncryptedPayload = CryptoBlobFactory.Create(256),
    };

    private Task<CommandResponse<ItemDto>?> CreateAsync(Guid user, Guid vaultId, ItemWriteDto dto, ApplicationDbContext? context = null)
    {
        context ??= _context;
        var command = new CreateItemCommand { VaultId = vaultId, Item = dto };
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return new CreateItemCommandHandler(context, new VaultAccessService(context, _time), _audit, _time).Handle(command, CancellationToken.None);
    }

    private async Task<ItemDto> CreatedAsync(Guid user, Guid? vaultId = null, ItemWriteDto? dto = null)
    {
        var response = await CreateAsync(user, vaultId ?? _vault.Id, dto ?? NewItem());
        Assert.IsNotNull(response);
        Assert.IsTrue(response.IsValid, string.Join("; ", response.Errors?.SelectMany(e => e.Value) ?? []));
        return response.Result!;
    }

    private Task<CommandResponse<ItemDto>?> UpdateAsync(Guid user, ItemDto current, byte[]? payload = null, int? revision = null, byte[]? rowVersion = null, Guid? vaultId = null, ApplicationDbContext? context = null)
    {
        context ??= _context;
        var command = new UpdateItemCommand
        {
            VaultId = vaultId ?? current.VaultId,
            Id = current.Id,
            Item = new ItemUpdateDto
            {
                EncryptedPayload = payload ?? CryptoBlobFactory.Create(256),
                Revision = revision ?? current.Revision + 1,
                RowVersion = rowVersion ?? current.RowVersion,
            },
        };
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return new UpdateItemCommandHandler(context, new VaultAccessService(context, _time), _audit, _config, _time).Handle(command, CancellationToken.None);
    }

    private async Task<ItemDto> UpdatedAsync(Guid user, ItemDto current, byte[]? payload = null)
    {
        var response = await UpdateAsync(user, current, payload);
        Assert.IsNotNull(response);
        Assert.IsTrue(response.IsValid, string.Join("; ", response.Errors?.SelectMany(e => e.Value) ?? []));
        return response.Result!;
    }

    private async Task<ItemDto[]?> ListAsync(Guid user, Guid vaultId, bool deleted = false)
    {
        var query = new GetItemsQuery { VaultId = vaultId, Deleted = deleted };
        query.SetExecutingUser(TestCurrentUser.Create(user));
        return await new GetItemsQueryHandler(_context, new VaultAccessService(_context, _time), _config).Handle(query, CancellationToken.None);
    }

    private async Task<ItemDto?> GetAsync(Guid user, Guid vaultId, Guid id)
    {
        var query = new GetItemQuery { VaultId = vaultId, Id = id };
        query.SetExecutingUser(TestCurrentUser.Create(user));
        return await new GetItemQueryHandler(_context, new VaultAccessService(_context, _time), _config).Handle(query, CancellationToken.None);
    }

    private async Task<ItemRevisionDto[]?> RevisionsAsync(Guid user, Guid vaultId, Guid id)
    {
        var query = new GetItemRevisionsQuery { VaultId = vaultId, Id = id };
        query.SetExecutingUser(TestCurrentUser.Create(user));
        return await new GetItemRevisionsQueryHandler(_context, new VaultAccessService(_context, _time)).Handle(query, CancellationToken.None);
    }

    [TestMethod]
    public async Task Creating_stores_the_ciphertext_as_revision_1_and_audits_it()
    {
        var dto = NewItem();

        var item = await CreatedAsync(_editor, dto: dto);

        Assert.AreEqual(dto.Id, item.Id);
        Assert.AreEqual(1, item.Revision);
        Assert.AreEqual(_editor, item.UpdatedByUserId);
        CollectionAssert.AreEqual(dto.EncryptedPayload, item.EncryptedPayload);
        var stored = await _context.Items.AsNoTracking().SingleAsync();
        Assert.AreEqual(_vault.Id, stored.VaultId);
        Assert.AreEqual(_editor, stored.CreatedByUserId);
        Assert.AreEqual(_time.GetUtcNow().UtcDateTime, stored.CreatedAt);
        Assert.IsNull(stored.DeletedAt);
        CollectionAssert.AreEqual(dto.EncryptedItemKey, stored.EncryptedItemKey);
        CollectionAssert.AreEqual(dto.EncryptedPayload, stored.EncryptedPayload);
        await _audit.Received(1).LogAsync(AuditAction.ItemCreated, AuditTargetType.Item, dto.Id,
            Arg.Is<IAuditDetails?>(d => d is ItemAuditDetails && ((ItemAuditDetails)d).VaultId == _vault.Id && ((ItemAuditDetails)d).Revision == 1),
            _editor, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task A_viewer_cannot_create_and_a_non_member_gets_not_found()
    {
        await Assert.ThrowsAsync<ForbiddenException>(() => CreateAsync(_viewer, _vault.Id, NewItem()));
        Assert.IsNull(await CreateAsync(_stranger, _vault.Id, NewItem()));
        Assert.IsNull(await CreateAsync(_owner, Guid.NewGuid(), NewItem()));
        Assert.AreEqual(0, await _context.Items.CountAsync());
    }

    [TestMethod]
    public async Task A_member_who_has_not_finished_joining_gets_not_found()
    {
        var pending = _context.AddUser("pending@example.com");
        var vault = _context.AddVault(_owner, new VaultSeeding.Member(pending, VaultPermission.Manage, VaultMemberStatus.PendingKey));

        Assert.IsNull(await CreateAsync(pending, vault.Id, NewItem()));
    }

    [TestMethod]
    public async Task The_item_key_must_be_wrapped_under_the_current_vault_key_version()
    {
        var response = await CreateAsync(_editor, _vault.Id, NewItem(keyVersion: 2));

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors.ContainsKey(nameof(ItemWriteDto.ItemKeyVaultKeyVersion)));
        Assert.AreEqual(0, await _context.Items.CountAsync());
    }

    [TestMethod]
    public async Task An_existing_id_is_a_conflict_even_when_it_belongs_to_another_vault()
    {
        var first = await CreatedAsync(_editor);

        var again = await CreateAsync(_editor, _vault.Id, NewItem() with { Id = first.Id });
        var elsewhere = await CreateAsync(_stranger, _otherVault.Id, NewItem() with { Id = first.Id });

        Assert.IsTrue(again!.Errors!.ContainsKey(ItemErrors.ConflictKey));
        Assert.IsTrue(elsewhere!.Errors!.ContainsKey(ItemErrors.ConflictKey));
        Assert.AreEqual(1, await _context.Items.CountAsync());
    }

    [TestMethod]
    public async Task Losing_a_race_for_the_same_id_is_a_conflict_not_an_error()
    {
        var dto = NewItem();
        await using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            other.Items.Add(new Item
            {
                Id = dto.Id,
                VaultId = _vault.Id,
                EncryptedItemKey = dto.EncryptedItemKey,
                ItemKeyVaultKeyVersion = 1,
                EncryptedPayload = dto.EncryptedPayload,
                Revision = 1,
            });
            other.SaveChanges();
        });

        var response = await CreateAsync(_editor, _vault.Id, dto, racing);

        Assert.IsTrue(response!.Errors!.ContainsKey(ItemErrors.ConflictKey));
    }

    [TestMethod]
    public async Task Editing_moves_the_old_payload_to_the_history_with_its_own_author_and_time()
    {
        var created = await CreatedAsync(_editor);
        _time.Advance(TimeSpan.FromHours(1));
        var payload = CryptoBlobFactory.Create(512);

        var edited = await UpdatedAsync(_owner, created, payload);

        Assert.AreEqual(2, edited.Revision);
        Assert.AreEqual(_owner, edited.UpdatedByUserId);
        Assert.AreEqual(_time.GetUtcNow().UtcDateTime, edited.UpdatedAt);
        CollectionAssert.AreEqual(payload, edited.EncryptedPayload);
        CollectionAssert.AreEqual(created.EncryptedItemKey, edited.EncryptedItemKey, "the item key stays");
        Assert.IsFalse(created.RowVersion.SequenceEqual(edited.RowVersion));
        var revision = await _context.ItemRevisions.AsNoTracking().SingleAsync();
        Assert.AreEqual(1, revision.Revision);
        Assert.AreEqual(_editor, revision.CreatedByUserId);
        Assert.AreEqual(created.UpdatedAt, revision.CreatedAt);
        CollectionAssert.AreEqual(created.EncryptedPayload, revision.EncryptedPayload);
        await _audit.Received(1).LogAsync(AuditAction.ItemUpdated, AuditTargetType.Item, created.Id,
            Arg.Is<IAuditDetails?>(d => d is ItemAuditDetails && ((ItemAuditDetails)d).Revision == 2),
            _owner, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task An_item_edited_12_times_keeps_exactly_the_last_10_revisions()
    {
        var item = await CreatedAsync(_editor);
        var payloads = new Dictionary<int, byte[]> { [1] = item.EncryptedPayload };

        for (var edit = 1; edit <= 12; edit++)
        {
            item = await UpdatedAsync(_editor, item);
            payloads[item.Revision] = item.EncryptedPayload;
        }

        Assert.AreEqual(13, item.Revision);
        var revisions = await _context.ItemRevisions.AsNoTracking().OrderBy(r => r.Revision).ToListAsync();
        CollectionAssert.AreEqual(Enumerable.Range(3, 10).ToArray(), revisions.Select(r => r.Revision).ToArray());
        foreach (var revision in revisions)
            CollectionAssert.AreEqual(payloads[revision.Revision], revision.EncryptedPayload);
    }

    [TestMethod]
    public async Task The_number_of_kept_revisions_is_configurable_and_history_is_per_item()
    {
        _config.MaxRevisions = 2;
        var first = await CreatedAsync(_editor);
        var second = await CreatedAsync(_editor);
        for (var i = 0; i < 4; i++)
            first = await UpdatedAsync(_editor, first);
        second = await UpdatedAsync(_editor, second);

        Assert.AreEqual(2, await _context.ItemRevisions.CountAsync(r => r.ItemId == first.Id));
        Assert.AreEqual(1, await _context.ItemRevisions.CountAsync(r => r.ItemId == second.Id));
    }

    [TestMethod]
    public async Task A_stale_row_version_is_a_conflict_that_returns_the_current_server_version()
    {
        var created = await CreatedAsync(_editor);
        var theirs = await UpdatedAsync(_owner, created);

        var mine = await UpdateAsync(_editor, created, revision: 2);

        Assert.IsFalse(mine!.IsValid);
        Assert.IsTrue(mine.Errors.ContainsKey(ItemErrors.ConflictKey));
        Assert.AreEqual(theirs.Revision, mine.Result!.Revision);
        CollectionAssert.AreEqual(theirs.EncryptedPayload, mine.Result.EncryptedPayload);
        CollectionAssert.AreEqual(theirs.RowVersion, mine.Result.RowVersion);
        Assert.AreEqual(1, await _context.ItemRevisions.CountAsync(), "the refused edit leaves no history");
    }

    [TestMethod]
    public async Task An_item_under_an_earlier_vault_key_version_cannot_be_edited()
    {
        var created = await CreatedAsync(_editor);
        await _context.Vaults.Where(v => v.Id == _vault.Id).ExecuteUpdateAsync(s => s.SetProperty(v => v.CurrentKeyVersion, 2));
        await _context.VaultMembers.Where(m => m.VaultId == _vault.Id).ExecuteUpdateAsync(s => s.SetProperty(m => m.KeyVersion, 2));
        _context.ChangeTracker.Clear();

        var response = await UpdateAsync(_editor, created);

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors.ContainsKey(nameof(ItemDto.ItemKeyVaultKeyVersion)));
        Assert.AreEqual(1, (await _context.Items.AsNoTracking().SingleAsync()).Revision);
        Assert.AreEqual(0, await _context.ItemRevisions.CountAsync());
    }

    [TestMethod]
    public async Task Saving_at_the_same_time_as_another_member_is_a_conflict()
    {
        var created = await CreatedAsync(_editor);
        ItemDto? theirs = null;
        await using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            var row = other.Items.Single();
            row.Revision = 2;
            row.EncryptedPayload = CryptoBlobFactory.Create(300);
            other.SaveChanges();
            theirs = ItemDto.From(row);
        });

        var mine = await UpdateAsync(_editor, created, context: racing);

        Assert.IsFalse(mine!.IsValid);
        Assert.IsTrue(mine.Errors.ContainsKey(ItemErrors.ConflictKey));
        Assert.AreEqual(2, mine.Result!.Revision);
        CollectionAssert.AreEqual(theirs!.RowVersion, mine.Result.RowVersion);
    }

    [TestMethod]
    [DataRow(1)]
    [DataRow(3)]
    [DataRow(0)]
    public async Task The_revision_must_be_exactly_the_next_one(int revision)
    {
        var created = await CreatedAsync(_editor);

        var response = await UpdateAsync(_editor, created, revision: revision);

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors.ContainsKey(nameof(ItemUpdateDto.Revision)));
        Assert.AreEqual(1, (await _context.Items.AsNoTracking().SingleAsync()).Revision);
        Assert.AreEqual(0, await _context.ItemRevisions.CountAsync());
    }

    [TestMethod]
    public async Task A_viewer_cannot_edit_and_a_non_member_or_a_wrong_vault_gets_not_found()
    {
        var created = await CreatedAsync(_editor);

        await Assert.ThrowsAsync<ForbiddenException>(() => UpdateAsync(_viewer, created));
        Assert.IsNull(await UpdateAsync(_stranger, created));
        Assert.IsNull(await UpdateAsync(_stranger, created, vaultId: _otherVault.Id), "the item isn't in that vault");
        Assert.IsNull(await UpdateAsync(_owner, created, vaultId: _otherVault.Id), "the owner isn't a member of that vault");
        Assert.IsNull(await UpdateAsync(_owner, created with { Id = Guid.NewGuid() }));
        Assert.AreEqual(1, (await _context.Items.AsNoTracking().SingleAsync()).Revision);
    }

    [TestMethod]
    public async Task An_item_in_the_trash_cannot_be_edited()
    {
        var created = await CreatedAsync(_editor);
        await _context.Items.ExecuteUpdateAsync(s => s.SetProperty(i => i.DeletedAt, _time.GetUtcNow().UtcDateTime));
        _context.ChangeTracker.Clear();
        var current = (await GetAsync(_editor, _vault.Id, created.Id))!;

        var response = await UpdateAsync(_editor, current);

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors.ContainsKey(nameof(Item.DeletedAt)));
    }

    [TestMethod]
    public async Task Editing_after_losing_access_is_not_found()
    {
        var expiring = _context.AddUser("expiring@example.com");
        var vault = _context.AddVault(_owner, new VaultSeeding.Member(expiring, VaultPermission.Edit, ExpiresAt: _time.GetUtcNow().UtcDateTime.AddDays(1)));
        var item = await CreatedAsync(expiring, vault.Id);
        _time.Advance(TimeSpan.FromDays(1));

        Assert.IsNull(await UpdateAsync(expiring, item));
        Assert.IsNull(await ListAsync(expiring, vault.Id));
    }

    [TestMethod]
    public async Task Listing_returns_the_vaults_live_items_and_the_trash_on_request()
    {
        var live = await CreatedAsync(_editor);
        var trashed = await CreatedAsync(_editor);
        await CreatedAsync(_stranger, _otherVault.Id);
        await _context.Items.Where(i => i.Id == trashed.Id).ExecuteUpdateAsync(s => s.SetProperty(i => i.DeletedAt, _time.GetUtcNow().UtcDateTime));

        var items = (await ListAsync(_viewer, _vault.Id))!;
        var trash = (await ListAsync(_viewer, _vault.Id, deleted: true))!;

        CollectionAssert.AreEqual(new[] { live.Id }, items.Select(i => i.Id).ToArray());
        CollectionAssert.AreEqual(new[] { trashed.Id }, trash.Select(i => i.Id).ToArray());
        Assert.IsNotNull(trash[0].DeletedAt);
        CollectionAssert.AreEqual(live.EncryptedPayload, items[0].EncryptedPayload);
        CollectionAssert.AreEqual(live.EncryptedItemKey, items[0].EncryptedItemKey);
    }

    [TestMethod]
    public async Task Listing_and_reading_need_membership_and_never_cross_vaults()
    {
        var mine = await CreatedAsync(_editor);
        var theirs = await CreatedAsync(_stranger, _otherVault.Id);

        Assert.IsNull(await ListAsync(_stranger, _vault.Id));
        Assert.IsNull(await ListAsync(_owner, _otherVault.Id));
        Assert.IsNull(await ListAsync(_owner, Guid.NewGuid()));
        Assert.IsNull(await GetAsync(_stranger, _vault.Id, mine.Id));
        Assert.IsNull(await GetAsync(_owner, _vault.Id, theirs.Id), "an item of another vault isn't found through this one");
        Assert.IsNotNull(await GetAsync(_viewer, _vault.Id, mine.Id));
    }

    [TestMethod]
    public async Task Revisions_are_listed_newest_first_with_their_own_payload_author_and_time()
    {
        var created = await CreatedAsync(_editor);
        _time.Advance(TimeSpan.FromHours(1));
        var second = await UpdatedAsync(_owner, created);
        _time.Advance(TimeSpan.FromHours(1));
        var third = await UpdatedAsync(_editor, second);
        var other = await CreatedAsync(_editor);
        await UpdatedAsync(_editor, other);

        var revisions = (await RevisionsAsync(_viewer, _vault.Id, created.Id))!;

        CollectionAssert.AreEqual(new[] { 2, 1 }, revisions.Select(r => r.Revision).ToArray(), "the current revision (3) is the item itself");
        Assert.AreEqual(3, third.Revision);
        CollectionAssert.AreEqual(second.EncryptedPayload, revisions[0].EncryptedPayload);
        Assert.AreEqual(_owner, revisions[0].CreatedByUserId);
        Assert.AreEqual(second.UpdatedAt, revisions[0].CreatedAt);
        CollectionAssert.AreEqual(created.EncryptedPayload, revisions[1].EncryptedPayload);
        Assert.AreEqual(_editor, revisions[1].CreatedByUserId);
    }

    [TestMethod]
    public async Task An_item_without_edits_has_an_empty_history()
    {
        var created = await CreatedAsync(_editor);

        var revisions = await RevisionsAsync(_viewer, _vault.Id, created.Id);

        Assert.IsNotNull(revisions);
        Assert.AreEqual(0, revisions.Length);
    }

    [TestMethod]
    public async Task Reading_the_history_needs_membership_and_the_item_must_be_in_that_vault()
    {
        var created = await CreatedAsync(_editor);
        await UpdatedAsync(_editor, created);
        var theirs = await CreatedAsync(_stranger, _otherVault.Id);
        await UpdatedAsync(_stranger, theirs);

        Assert.IsNull(await RevisionsAsync(_stranger, _vault.Id, created.Id));
        Assert.IsNull(await RevisionsAsync(_owner, Guid.NewGuid(), created.Id));
        Assert.IsNull(await RevisionsAsync(_owner, _vault.Id, Guid.NewGuid()));
        Assert.IsNull(await RevisionsAsync(_owner, _vault.Id, theirs.Id), "an item of another vault isn't found through this one");
        Assert.IsNull(await RevisionsAsync(_owner, _otherVault.Id, theirs.Id), "the owner isn't a member of that vault");
        Assert.AreEqual(1, (await RevisionsAsync(_viewer, _vault.Id, created.Id))!.Length);
    }

    [TestMethod]
    public async Task The_history_of_an_item_in_the_trash_can_still_be_read()
    {
        var created = await CreatedAsync(_editor);
        await UpdatedAsync(_editor, created);
        await _context.Items.ExecuteUpdateAsync(s => s.SetProperty(i => i.DeletedAt, _time.GetUtcNow().UtcDateTime));
        _context.ChangeTracker.Clear();

        Assert.AreEqual(1, (await RevisionsAsync(_viewer, _vault.Id, created.Id))!.Length);
    }

    [TestMethod]
    public async Task Handlers_refuse_a_request_without_a_signed_in_user()
    {
        var command = new CreateItemCommand { VaultId = _vault.Id, Item = NewItem() };
        var handler = new CreateItemCommandHandler(_context, new VaultAccessService(_context, _time), _audit, _time);

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => handler.Handle(command, CancellationToken.None));
    }

    [TestMethod]
    public async Task Deleting_a_vault_deletes_its_items_and_their_history()
    {
        var item = await CreatedAsync(_editor);
        await UpdatedAsync(_editor, item);

        _context.Vaults.Remove(await _context.Vaults.SingleAsync(v => v.Id == _vault.Id));
        await _context.SaveChangesAsync();

        Assert.AreEqual(0, await _context.Items.CountAsync());
        Assert.AreEqual(0, await _context.ItemRevisions.CountAsync());
    }
}