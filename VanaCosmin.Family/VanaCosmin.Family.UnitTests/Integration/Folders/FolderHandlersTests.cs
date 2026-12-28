using Microsoft.EntityFrameworkCore;
using NSubstitute;
using VanaCosmin.Family.Application.Folders;
using VanaCosmin.Family.Application.Folders.Commands.CreateFolder;
using VanaCosmin.Family.Application.Folders.Commands.DeleteFolder;
using VanaCosmin.Family.Application.Folders.Commands.UpdateFolder;
using VanaCosmin.Family.Application.Folders.Dto;
using VanaCosmin.Family.Application.Folders.Queries.GetFolders;
using VanaCosmin.Family.Application.Items;
using VanaCosmin.Family.Application.Items.Commands.CreateItem;
using VanaCosmin.Family.Application.Items.Commands.UpdateItem;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Common.Configuration;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Folders;

[TestClass]
public sealed class FolderHandlersTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IAuditService _audit = Substitute.For<IAuditService>();
    private readonly Guid _owner;
    private readonly Guid _editor;
    private readonly Guid _viewer;
    private readonly Guid _stranger;
    private readonly Vault _vault;
    private readonly Vault _otherVault;

    public FolderHandlersTests()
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

    private VaultAccessService Access(ApplicationDbContext context) => new(context, _time);

    private static FolderWriteDto NewFolder(Guid? parentId = null, int keyVersion = 1) => new()
    {
        Id = Guid.NewGuid(),
        ParentFolderId = parentId,
        EncryptedName = CryptoBlobFactory.Create(256),
        KeyVersion = keyVersion,
    };

    private Task<CommandResponse<FolderDto>?> CreateAsync(Guid user, Guid vaultId, FolderWriteDto dto)
    {
        var command = new CreateFolderCommand { VaultId = vaultId, Folder = dto };
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return new CreateFolderCommandHandler(_context, Access(_context), _audit).Handle(command, CancellationToken.None);
    }

    private async Task<FolderDto> CreatedAsync(Guid? parentId = null, Guid? user = null, Guid? vaultId = null)
    {
        var response = await CreateAsync(user ?? _editor, vaultId ?? _vault.Id, NewFolder(parentId));
        Assert.IsNotNull(response);
        Assert.IsTrue(response.IsValid, Errors(response));
        return response.Result!;
    }

    private Task<CommandResponse<FolderDto>?> UpdateAsync(Guid user, FolderDto current, Guid? parentId, byte[]? name = null, int keyVersion = 1, byte[]? rowVersion = null, Guid? vaultId = null, ApplicationDbContext? context = null)
    {
        context ??= _context;
        var command = new UpdateFolderCommand
        {
            VaultId = vaultId ?? current.VaultId,
            Id = current.Id,
            Folder = new FolderUpdateDto
            {
                ParentFolderId = parentId,
                EncryptedName = name ?? current.EncryptedName,
                KeyVersion = keyVersion,
                RowVersion = rowVersion ?? current.RowVersion,
            },
        };
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return new UpdateFolderCommandHandler(context, Access(context), _audit).Handle(command, CancellationToken.None);
    }

    private Task<CommandResponse?> DeleteAsync(Guid user, Guid vaultId, Guid id, ApplicationDbContext? context = null)
    {
        context ??= _context;
        var command = new DeleteFolderCommand { VaultId = vaultId, Id = id };
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return new DeleteFolderCommandHandler(context, Access(context), _audit).Handle(command, CancellationToken.None);
    }

    private async Task<FolderDto[]?> ListAsync(Guid user, Guid vaultId)
    {
        var query = new GetFoldersQuery { VaultId = vaultId };
        query.SetExecutingUser(TestCurrentUser.Create(user));
        return await new GetFoldersQueryHandler(_context, Access(_context)).Handle(query, CancellationToken.None);
    }

    private async Task<FolderDto> ReloadAsync(Guid id)
    {
        _context.ChangeTracker.Clear();
        return await _context.Folders.AsNoTracking().Where(f => f.Id == id).Select(FolderDto.Projection).SingleAsync();
    }

    private Item SeedItem(Guid? folderId, DateTime? deletedAt = null, Vault? vault = null)
    {
        var item = new Item
        {
            Id = Guid.NewGuid(),
            VaultId = (vault ?? _vault).Id,
            FolderId = folderId,
            EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
            ItemKeyVaultKeyVersion = 1,
            EncryptedPayload = CryptoBlobFactory.Create(256),
            Revision = 1,
            CreatedByUserId = _editor,
            UpdatedByUserId = _editor,
            DeletedAt = deletedAt,
        };
        _context.Items.Add(item);
        _context.SaveChanges();
        return item;
    }

    private static string Errors(CommandResponse response) =>
        string.Join("; ", response.Errors?.SelectMany(e => e.Value) ?? []);

    [TestMethod]
    public async Task Creating_stores_the_ciphertext_and_audits_it()
    {
        var dto = NewFolder();

        var response = await CreateAsync(_editor, _vault.Id, dto);

        Assert.IsTrue(response!.IsValid, Errors(response));
        Assert.AreEqual(dto.Id, response.Result!.Id);
        Assert.AreEqual(8, response.Result.RowVersion.Length);
        var stored = await _context.Folders.AsNoTracking().SingleAsync();
        Assert.AreEqual(_vault.Id, stored.VaultId);
        Assert.IsNull(stored.ParentFolderId);
        Assert.AreEqual(1, stored.KeyVersion);
        CollectionAssert.AreEqual(dto.EncryptedName, stored.EncryptedName);
        await _audit.Received(1).LogAsync(AuditAction.FolderCreated, AuditTargetType.Folder, dto.Id,
            Arg.Is<IAuditDetails?>(d => d is FolderAuditDetails && ((FolderAuditDetails)d).VaultId == _vault.Id),
            _editor, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Sub_folders_can_be_nested()
    {
        var parent = await CreatedAsync();
        var child = await CreatedAsync(parent.Id);
        var grandchild = await CreatedAsync(child.Id);

        Assert.AreEqual(parent.Id, child.ParentFolderId);
        Assert.AreEqual(child.Id, grandchild.ParentFolderId);
    }

    [TestMethod]
    public async Task A_parent_must_exist_in_the_same_vault()
    {
        var foreign = _context.AddFolder(_otherVault.Id);

        var crossVault = await CreateAsync(_editor, _vault.Id, NewFolder(foreign.Id));
        var missing = await CreateAsync(_editor, _vault.Id, NewFolder(Guid.NewGuid()));

        Assert.IsTrue(crossVault!.Errors!.ContainsKey(nameof(FolderWriteDto.ParentFolderId)));
        Assert.IsTrue(missing!.Errors!.ContainsKey(nameof(FolderWriteDto.ParentFolderId)));
        Assert.AreEqual(0, await _context.Folders.CountAsync(f => f.VaultId == _vault.Id));
    }

    [TestMethod]
    public async Task The_name_must_be_encrypted_under_the_current_vault_key()
    {
        var response = await CreateAsync(_editor, _vault.Id, NewFolder(keyVersion: 2));

        Assert.IsTrue(response!.Errors!.ContainsKey(nameof(FolderWriteDto.KeyVersion)));
        Assert.AreEqual(0, await _context.Folders.CountAsync());
    }

    [TestMethod]
    public async Task An_existing_id_is_a_conflict_even_in_another_vault()
    {
        var foreign = _context.AddFolder(_otherVault.Id);

        var response = await CreateAsync(_editor, _vault.Id, NewFolder() with { Id = foreign.Id });

        Assert.IsTrue(response!.Errors!.ContainsKey(FolderErrors.ConflictKey));
        Assert.AreEqual(1, await _context.Folders.CountAsync());
    }

    [TestMethod]
    public async Task A_viewer_can_list_but_not_change_folders()
    {
        var folder = await CreatedAsync();

        Assert.AreEqual(1, (await ListAsync(_viewer, _vault.Id))!.Length);
        await Assert.ThrowsAsync<ForbiddenException>(() => CreateAsync(_viewer, _vault.Id, NewFolder()));
        await Assert.ThrowsAsync<ForbiddenException>(() => UpdateAsync(_viewer, folder, null, CryptoBlobFactory.Create(256)));
        await Assert.ThrowsAsync<ForbiddenException>(() => DeleteAsync(_viewer, _vault.Id, folder.Id));
        Assert.AreEqual(1, await _context.Folders.CountAsync());
    }

    [TestMethod]
    public async Task Editors_and_managers_can_change_folders()
    {
        var byEditor = await CreatedAsync(user: _editor);
        var byOwner = await CreatedAsync(user: _owner);

        Assert.IsTrue((await UpdateAsync(_owner, byEditor, byOwner.Id))!.IsValid);
        Assert.IsTrue((await DeleteAsync(_editor, _vault.Id, byOwner.Id))!.IsValid);
    }

    [TestMethod]
    public async Task Non_members_pending_and_expired_members_get_not_found()
    {
        var pending = _context.AddUser("pending@example.com");
        var expiring = _context.AddUser("expiring@example.com");
        var vault = _context.AddVault(_owner,
            new VaultSeeding.Member(pending, VaultPermission.Manage, VaultMemberStatus.PendingKey),
            new VaultSeeding.Member(expiring, VaultPermission.Manage, ExpiresAt: _time.GetUtcNow().UtcDateTime.AddHours(1)));
        var folder = await CreatedAsync(user: _owner, vaultId: vault.Id);
        _time.Advance(TimeSpan.FromHours(1));

        foreach (var outsider in new[] { _stranger, pending, expiring })
        {
            Assert.IsNull(await ListAsync(outsider, vault.Id));
            Assert.IsNull(await CreateAsync(outsider, vault.Id, NewFolder()));
            Assert.IsNull(await UpdateAsync(outsider, folder, null));
            Assert.IsNull(await DeleteAsync(outsider, vault.Id, folder.Id));
        }
        Assert.AreEqual(1, await _context.Folders.CountAsync());
    }

    [TestMethod]
    public async Task A_folder_of_another_vault_is_not_found_through_this_one()
    {
        var foreign = FolderDto.From(_context.AddFolder(_otherVault.Id));

        Assert.IsNull(await UpdateAsync(_owner, foreign, null, vaultId: _vault.Id));
        Assert.IsNull(await DeleteAsync(_owner, _vault.Id, foreign.Id));
        Assert.IsNull(await DeleteAsync(_owner, _vault.Id, Guid.NewGuid()));
        Assert.AreEqual(1, await _context.Folders.CountAsync(f => f.VaultId == _otherVault.Id));
    }

    [TestMethod]
    public async Task Listing_returns_only_the_vaults_folders_as_ciphertext()
    {
        var parent = await CreatedAsync();
        var child = await CreatedAsync(parent.Id);
        _context.AddFolder(_otherVault.Id);

        var folders = (await ListAsync(_viewer, _vault.Id))!;

        CollectionAssert.AreEquivalent(new[] { parent.Id, child.Id }, folders.Select(f => f.Id).ToArray());
        var listedChild = folders.Single(f => f.Id == child.Id);
        Assert.AreEqual(parent.Id, listedChild.ParentFolderId);
        CollectionAssert.AreEqual(child.EncryptedName, listedChild.EncryptedName);
        Assert.AreEqual(0, (await ListAsync(_stranger, _otherVault.Id))!.Count(f => f.VaultId == _vault.Id));
    }

    [TestMethod]
    public async Task Renaming_replaces_the_encrypted_name_and_audits_it()
    {
        var folder = await CreatedAsync();
        var name = CryptoBlobFactory.Create(300);

        var response = await UpdateAsync(_editor, folder, null, name);

        Assert.IsTrue(response!.IsValid, Errors(response));
        CollectionAssert.AreEqual(name, response.Result!.EncryptedName);
        Assert.IsFalse(folder.RowVersion.SequenceEqual(response.Result.RowVersion));
        CollectionAssert.AreEqual(name, (await ReloadAsync(folder.Id)).EncryptedName);
        await _audit.Received(1).LogAsync(AuditAction.FolderUpdated, AuditTargetType.Folder, folder.Id,
            Arg.Any<IAuditDetails?>(), _editor, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Moving_changes_the_parent_and_back_to_the_top_level()
    {
        var a = await CreatedAsync();
        var b = await CreatedAsync();

        var moved = (await UpdateAsync(_editor, b, a.Id))!;
        Assert.IsTrue(moved.IsValid, Errors(moved));
        Assert.AreEqual(a.Id, (await ReloadAsync(b.Id)).ParentFolderId);

        var back = (await UpdateAsync(_editor, moved.Result!, null))!;
        Assert.IsTrue(back.IsValid, Errors(back));
        Assert.IsNull((await ReloadAsync(b.Id)).ParentFolderId);
    }

    [TestMethod]
    public async Task Moving_a_folder_under_its_direct_child_is_rejected()
    {
        var parent = await CreatedAsync();
        var child = await CreatedAsync(parent.Id);

        var response = await UpdateAsync(_editor, parent, child.Id);

        Assert.IsFalse(response!.IsValid);
        Assert.IsTrue(response.Errors!.ContainsKey(nameof(FolderUpdateDto.ParentFolderId)));
        Assert.IsNull((await ReloadAsync(parent.Id)).ParentFolderId);
    }

    [TestMethod]
    public async Task Moving_a_folder_under_a_deep_descendant_is_rejected()
    {
        var root = await CreatedAsync();
        var level1 = await CreatedAsync(root.Id);
        var level2 = await CreatedAsync(level1.Id);
        var level3 = await CreatedAsync(level2.Id);

        var response = await UpdateAsync(_editor, root, level3.Id);

        Assert.IsTrue(response!.Errors!.ContainsKey(nameof(FolderUpdateDto.ParentFolderId)));
        Assert.IsTrue(response.Errors![nameof(FolderUpdateDto.ParentFolderId)].Contains(FolderErrors.Cycle));
        Assert.IsNull((await ReloadAsync(root.Id)).ParentFolderId);
    }

    [TestMethod]
    public async Task Moving_a_folder_under_itself_is_rejected()
    {
        var folder = await CreatedAsync();

        var response = await UpdateAsync(_editor, folder, folder.Id);

        Assert.IsTrue(response!.Errors!.ContainsKey(nameof(FolderUpdateDto.ParentFolderId)));
    }

    [TestMethod]
    public async Task Moving_under_a_folder_of_another_vault_or_a_missing_one_is_rejected()
    {
        var folder = await CreatedAsync();
        var foreign = _context.AddFolder(_otherVault.Id);

        var crossVault = await UpdateAsync(_editor, folder, foreign.Id);
        var missing = await UpdateAsync(_editor, folder, Guid.NewGuid());

        Assert.IsTrue(crossVault!.Errors!.ContainsKey(nameof(FolderUpdateDto.ParentFolderId)));
        Assert.IsTrue(missing!.Errors!.ContainsKey(nameof(FolderUpdateDto.ParentFolderId)));
        Assert.IsNull((await ReloadAsync(folder.Id)).ParentFolderId);
    }

    [TestMethod]
    public async Task An_update_must_use_the_current_vault_key()
    {
        var folder = await CreatedAsync();

        var response = await UpdateAsync(_editor, folder, null, CryptoBlobFactory.Create(256), keyVersion: 2);

        Assert.IsTrue(response!.Errors!.ContainsKey(nameof(FolderUpdateDto.KeyVersion)));
    }

    [TestMethod]
    public async Task A_stale_row_version_is_a_conflict_that_returns_the_current_folder()
    {
        var folder = await CreatedAsync();
        var theirs = (await UpdateAsync(_owner, folder, null, CryptoBlobFactory.Create(256)))!.Result!;

        var mine = await UpdateAsync(_editor, folder, null, CryptoBlobFactory.Create(256));

        Assert.IsFalse(mine!.IsValid);
        Assert.IsTrue(mine.Errors!.ContainsKey(FolderErrors.ConflictKey));
        CollectionAssert.AreEqual(theirs.RowVersion, mine.Result!.RowVersion);
        CollectionAssert.AreEqual(theirs.EncryptedName, mine.Result.EncryptedName);
    }

    [TestMethod]
    public async Task Two_concurrent_moves_cannot_form_a_cycle_together()
    {
        var a = await CreatedAsync();
        var b = await CreatedAsync();
        await using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            var command = new UpdateFolderCommand
            {
                VaultId = _vault.Id,
                Id = b.Id,
                Folder = new FolderUpdateDto { ParentFolderId = a.Id, EncryptedName = b.EncryptedName, KeyVersion = 1, RowVersion = b.RowVersion },
            };
            command.SetExecutingUser(TestCurrentUser.Create(_owner));
            var theirs = new UpdateFolderCommandHandler(other, Access(other), _audit).Handle(command, CancellationToken.None).GetAwaiter().GetResult();
            Assert.IsTrue(theirs!.IsValid, Errors(theirs));
        });

        var mine = await UpdateAsync(_editor, a, b.Id, context: racing);

        Assert.IsFalse(mine!.IsValid);
        Assert.IsTrue(mine.Errors!.ContainsKey(FolderErrors.ConflictKey));
        Assert.IsNull((await ReloadAsync(a.Id)).ParentFolderId, "the losing move changed nothing");
        Assert.AreEqual(a.Id, (await ReloadAsync(b.Id)).ParentFolderId);
    }

    [TestMethod]
    public async Task Renaming_without_moving_does_not_touch_other_folders()
    {
        var parent = await CreatedAsync();
        var child = await CreatedAsync(parent.Id);

        Assert.IsTrue((await UpdateAsync(_editor, child, parent.Id, CryptoBlobFactory.Create(256)))!.IsValid);

        CollectionAssert.AreEqual(parent.RowVersion, (await ReloadAsync(parent.Id)).RowVersion);
    }

    [TestMethod]
    public async Task Deleting_moves_items_and_sub_folders_to_the_parent()
    {
        var root = await CreatedAsync();
        var folder = await CreatedAsync(root.Id);
        var child = await CreatedAsync(folder.Id);
        var grandchild = await CreatedAsync(child.Id);
        var live = SeedItem(folder.Id);
        var trashed = SeedItem(folder.Id, deletedAt: _time.GetUtcNow().UtcDateTime);
        var inChild = SeedItem(child.Id);
        var elsewhere = SeedItem(root.Id);

        var response = await DeleteAsync(_editor, _vault.Id, folder.Id);

        Assert.IsTrue(response!.IsValid, Errors(response));
        _context.ChangeTracker.Clear();
        Assert.IsFalse(await _context.Folders.AnyAsync(f => f.Id == folder.Id));
        Assert.AreEqual(root.Id, (await ReloadAsync(child.Id)).ParentFolderId);
        Assert.AreEqual(child.Id, (await ReloadAsync(grandchild.Id)).ParentFolderId, "deeper levels keep their parent");
        var items = await _context.Items.AsNoTracking().ToDictionaryAsync(i => i.Id);
        Assert.AreEqual(4, items.Count, "no item is deleted");
        Assert.AreEqual(root.Id, items[live.Id].FolderId);
        Assert.AreEqual(root.Id, items[trashed.Id].FolderId, "trashed items move too");
        Assert.IsNotNull(items[trashed.Id].DeletedAt);
        Assert.AreEqual(child.Id, items[inChild.Id].FolderId);
        Assert.AreEqual(root.Id, items[elsewhere.Id].FolderId);
        await _audit.Received(1).LogAsync(AuditAction.FolderDeleted, AuditTargetType.Folder, folder.Id,
            Arg.Is<IAuditDetails?>(d => d is FolderAuditDetails && ((FolderAuditDetails)d).ParentFolderId == root.Id),
            _editor, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Deleting_a_top_level_folder_moves_its_contents_to_the_top_level()
    {
        var folder = await CreatedAsync();
        var child = await CreatedAsync(folder.Id);
        var item = SeedItem(folder.Id);

        Assert.IsTrue((await DeleteAsync(_editor, _vault.Id, folder.Id))!.IsValid);

        _context.ChangeTracker.Clear();
        Assert.IsNull((await ReloadAsync(child.Id)).ParentFolderId);
        Assert.IsNull((await _context.Items.AsNoTracking().SingleAsync(i => i.Id == item.Id)).FolderId);
    }

    [TestMethod]
    public async Task An_item_put_into_the_folder_while_it_is_deleted_makes_the_delete_a_conflict()
    {
        var folder = await CreatedAsync();
        var item = SeedItem(folder.Id);
        await using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            other.Items.Add(new Item
            {
                Id = Guid.NewGuid(),
                VaultId = _vault.Id,
                FolderId = folder.Id,
                EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
                ItemKeyVaultKeyVersion = 1,
                EncryptedPayload = CryptoBlobFactory.Create(256),
                Revision = 1,
            });
            other.SaveChanges();
        });

        var response = await DeleteAsync(_editor, _vault.Id, folder.Id, racing);

        Assert.IsTrue(response!.Errors!.ContainsKey(FolderErrors.ConflictKey));
        _context.ChangeTracker.Clear();
        Assert.IsTrue(await _context.Folders.AnyAsync(f => f.Id == folder.Id), "nothing changed");
        Assert.AreEqual(folder.Id, (await _context.Items.AsNoTracking().SingleAsync(i => i.Id == item.Id)).FolderId);
    }

    private Task<CommandResponse<ItemDto>?> CreateItemAsync(Guid? folderId, Guid? vaultId = null)
    {
        var command = new CreateItemCommand
        {
            VaultId = vaultId ?? _vault.Id,
            Item = new ItemWriteDto
            {
                Id = Guid.NewGuid(),
                FolderId = folderId,
                EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
                ItemKeyVaultKeyVersion = 1,
                EncryptedPayload = CryptoBlobFactory.Create(256),
            },
        };
        command.SetExecutingUser(TestCurrentUser.Create(_editor));
        return new CreateItemCommandHandler(_context, Access(_context), _audit, _time).Handle(command, CancellationToken.None);
    }

    private Task<CommandResponse<ItemDto>?> MoveItemAsync(ItemDto item, Guid? folderId)
    {
        var command = new UpdateItemCommand
        {
            VaultId = item.VaultId,
            Id = item.Id,
            Item = new ItemUpdateDto
            {
                FolderId = folderId,
                EncryptedPayload = CryptoBlobFactory.Create(256),
                Revision = item.Revision + 1,
                RowVersion = item.RowVersion,
            },
        };
        command.SetExecutingUser(TestCurrentUser.Create(_editor));
        return new UpdateItemCommandHandler(_context, Access(_context), _audit, new ItemsConfig(), _time).Handle(command, CancellationToken.None);
    }

    [TestMethod]
    public async Task An_item_can_be_created_in_a_folder_and_moved_between_folders()
    {
        var first = await CreatedAsync();
        var second = await CreatedAsync();

        var created = (await CreateItemAsync(first.Id))!;
        Assert.IsTrue(created.IsValid, Errors(created));
        Assert.AreEqual(first.Id, created.Result!.FolderId);

        var moved = (await MoveItemAsync(created.Result, second.Id))!;
        Assert.IsTrue(moved.IsValid, Errors(moved));
        Assert.AreEqual(second.Id, moved.Result!.FolderId);

        var out_ = (await MoveItemAsync(moved.Result, null))!;
        Assert.IsTrue(out_.IsValid, Errors(out_));
        Assert.IsNull((await _context.Items.AsNoTracking().SingleAsync()).FolderId);
    }

    [TestMethod]
    public async Task An_item_cannot_use_a_folder_of_another_vault()
    {
        var foreign = _context.AddFolder(_otherVault.Id);
        var created = (await CreateItemAsync(null))!.Result!;

        var create = await CreateItemAsync(foreign.Id);
        var createMissing = await CreateItemAsync(Guid.NewGuid());
        var move = await MoveItemAsync(created, foreign.Id);

        Assert.IsTrue(create!.Errors!.ContainsKey(nameof(ItemWriteDto.FolderId)));
        Assert.IsTrue(createMissing!.Errors!.ContainsKey(nameof(ItemWriteDto.FolderId)));
        Assert.IsTrue(move!.Errors!.ContainsKey(nameof(ItemUpdateDto.FolderId)));
        Assert.AreEqual(ItemErrors.NoFolder, move.Errors![nameof(ItemUpdateDto.FolderId)].Single());
        Assert.AreEqual(1, await _context.Items.CountAsync());
        Assert.IsNull((await _context.Items.AsNoTracking().SingleAsync()).FolderId);
    }

    [TestMethod]
    public async Task Deleting_a_vault_deletes_its_folders_and_the_items_in_them()
    {
        var folder = await CreatedAsync();
        var child = await CreatedAsync(folder.Id);
        SeedItem(child.Id);
        var otherFolder = _context.AddFolder(_otherVault.Id);

        _context.ChangeTracker.Clear();
        _context.Vaults.Remove(await _context.Vaults.SingleAsync(v => v.Id == _vault.Id));
        await _context.SaveChangesAsync();

        Assert.AreEqual(0, await _context.Items.CountAsync());
        CollectionAssert.AreEqual(new[] { otherFolder.Id }, await _context.Folders.Select(f => f.Id).ToArrayAsync());
    }
}