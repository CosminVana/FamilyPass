using Microsoft.EntityFrameworkCore;
using NSubstitute;
using VanaCosmin.Family.Application.Items;
using VanaCosmin.Family.Application.Items.Commands.MoveItem;
using VanaCosmin.Family.Application.Items.Dto;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Items;

[TestClass]
public sealed class MoveItemHandlersTests : IDisposable
{
    private readonly SqliteDbContextFactory _factory = new();
    private readonly ApplicationDbContext _context;
    private readonly TestTimeProvider _time = new();
    private readonly IAuditService _audit = Substitute.For<IAuditService>();
    private readonly Guid _ana;
    private readonly Guid _bob;
    private readonly Guid _carol;
    private readonly Vault _personal;
    private readonly Vault _shared;
    private readonly Vault _other;
    private readonly Item _item;

    public MoveItemHandlersTests()
    {
        _context = _factory.CreateContext();
        _ana = _context.AddUser("ana@example.com");
        _bob = _context.AddUser("bob@example.com");
        _carol = _context.AddUser("carol@example.com");
        _personal = _context.AddVault(_ana);
        _personal.Type = VaultType.Personal;
        _shared = _context.AddVault(_ana, new VaultSeeding.Member(_bob, VaultPermission.Edit));
        _other = _context.AddVault(_bob, new VaultSeeding.Member(_ana, VaultPermission.View), new VaultSeeding.Member(_carol, VaultPermission.Manage));
        _item = new Item
        {
            Id = Guid.NewGuid(),
            VaultId = _personal.Id,
            EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
            ItemKeyVaultKeyVersion = 1,
            EncryptedPayload = CryptoBlobFactory.Create(256),
            Revision = 3,
            CreatedByUserId = _ana,
            UpdatedByUserId = _ana,
            CreatedAt = _time.GetUtcNow().UtcDateTime,
            UpdatedAt = _time.GetUtcNow().UtcDateTime,
            Revisions =
            [
                new ItemRevision { Revision = 1, EncryptedPayload = CryptoBlobFactory.Create(200), CreatedByUserId = _ana, CreatedAt = _time.GetUtcNow().UtcDateTime },
                new ItemRevision { Revision = 2, EncryptedPayload = CryptoBlobFactory.Create(200), CreatedByUserId = _ana, CreatedAt = _time.GetUtcNow().UtcDateTime },
            ],
        };
        _context.Items.Add(_item);
        _context.UserItemPreferences.Add(new UserItemPreference { UserId = _ana, ItemId = _item.Id, IsFavorite = true });
        _context.SaveChanges();
        _context.ChangeTracker.Clear();
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private ItemMoveDto Move(Guid target, Guid? folderId = null, int revision = 3, int keyVersion = 1) => new()
    {
        TargetVaultId = target,
        FolderId = folderId,
        Revision = revision,
        EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
        ItemKeyVaultKeyVersion = keyVersion,
        EncryptedPayload = CryptoBlobFactory.Create(300),
    };

    private Task<CommandResponse<ItemDto>?> MoveAsync(Guid caller, ItemMoveDto dto, Guid? itemId = null, ApplicationDbContext? context = null)
    {
        context ??= _context;
        var command = new MoveItemCommand { Id = itemId ?? _item.Id, Move = dto };
        command.SetExecutingUser(TestCurrentUser.Create(caller));
        return new MoveItemCommandHandler(context, new VaultAccessService(context, _time), _audit, _time).Handle(command, CancellationToken.None);
    }

    private async Task<Item> ItemAsync()
    {
        await using var fresh = _factory.CreateContext();
        return await fresh.Items.Include(i => i.Revisions).AsNoTracking().SingleAsync(i => i.Id == _item.Id);
    }

    [TestMethod]
    public async Task Sharing_moves_the_re_keyed_item_to_its_next_revision_without_its_history()
    {
        var folder = _context.AddFolder(_shared.Id);
        var dto = Move(_shared.Id, folder.Id);

        var response = await MoveAsync(_ana, dto);

        Assert.IsTrue(response!.IsValid);
        Assert.AreEqual(_shared.Id, response.Result!.VaultId);
        Assert.IsTrue(response.Result.IsFavorite, "the mover keeps their favorite");
        var item = await ItemAsync();
        Assert.AreEqual((_shared.Id, (Guid?)folder.Id, 4), (item.VaultId, item.FolderId, item.Revision));
        CollectionAssert.AreEqual(dto.EncryptedItemKey, item.EncryptedItemKey);
        CollectionAssert.AreEqual(dto.EncryptedPayload, item.EncryptedPayload);
        Assert.IsEmpty(item.Revisions);
        await _audit.Received(1).LogAsync(AuditAction.ItemMoved, AuditTargetType.Item, _item.Id,
            new ItemMoveAuditDetails(_personal.Id, _shared.Id), _ana, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Stopping_sharing_drops_favorites_of_people_who_lose_access()
    {
        await MoveAsync(_ana, Move(_shared.Id));
        _context.UserItemPreferences.Add(new UserItemPreference { UserId = _bob, ItemId = _item.Id, IsFavorite = true });
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();

        var back = await MoveAsync(_ana, Move(_personal.Id, revision: 4));

        Assert.IsTrue(back!.IsValid);
        await using var fresh = _factory.CreateContext();
        CollectionAssert.AreEqual(new[] { _ana }, await fresh.UserItemPreferences.Select(p => p.UserId).ToArrayAsync());
    }

    [TestMethod]
    public async Task Moving_out_needs_Manage_on_the_source_and_Edit_on_the_target()
    {
        await MoveAsync(_ana, Move(_shared.Id));
        _context.ChangeTracker.Clear();

        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => MoveAsync(_bob, Move(_other.Id, revision: 4)));
        await Assert.ThrowsExactlyAsync<ForbiddenException>(() => MoveAsync(_ana, Move(_other.Id, revision: 4)));
        Assert.IsNull(await MoveAsync(_carol, Move(_other.Id, revision: 4)));
        Assert.IsNull(await MoveAsync(_ana, Move(_shared.Id), Guid.NewGuid()));
        Assert.AreEqual(_shared.Id, (await ItemAsync()).VaultId);
    }

    [TestMethod]
    public async Task The_target_key_version_folder_and_revision_must_match()
    {
        var foreignFolder = _context.AddFolder(_other.Id);

        var oldKey = await MoveAsync(_ana, Move(_shared.Id, keyVersion: 2));
        var wrongFolder = await MoveAsync(_ana, Move(_shared.Id, foreignFolder.Id));
        var stale = await MoveAsync(_ana, Move(_shared.Id, revision: 2));
        var same = await MoveAsync(_ana, Move(_personal.Id));

        Assert.AreEqual(ItemErrors.KeyVersion, oldKey!.Errors![nameof(ItemMoveDto.ItemKeyVaultKeyVersion)].Single());
        Assert.AreEqual(ItemErrors.NoFolder, wrongFolder!.Errors![nameof(ItemMoveDto.FolderId)].Single());
        Assert.IsTrue(stale!.Errors!.ContainsKey(ItemErrors.ConflictKey));
        Assert.AreEqual(ItemErrors.SameVault, same!.Errors![nameof(ItemMoveDto.TargetVaultId)].Single());
        Assert.AreEqual(_personal.Id, (await ItemAsync()).VaultId);
    }

    [TestMethod]
    public async Task Items_in_the_trash_are_restored_before_they_move()
    {
        (await _context.Items.SingleAsync(i => i.Id == _item.Id)).DeletedAt = _time.GetUtcNow().UtcDateTime;
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();

        var response = await MoveAsync(_ana, Move(_shared.Id));

        Assert.AreEqual(ItemErrors.MoveFromTrash, response!.Errors!.Values.Single().Single());
    }

    [TestMethod]
    public async Task An_edit_during_the_move_makes_it_fail_and_keeps_the_history()
    {
        await using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            other.Items.Single(i => i.Id == _item.Id).EncryptedPayload = CryptoBlobFactory.Create(310);
            other.SaveChanges();
        });

        var response = await MoveAsync(_ana, Move(_shared.Id), context: racing);

        Assert.IsTrue(response!.Errors!.ContainsKey(ItemErrors.ConflictKey));
        var item = await ItemAsync();
        Assert.AreEqual(_personal.Id, item.VaultId);
        Assert.HasCount(2, item.Revisions);
    }

    [TestMethod]
    public async Task The_validator_needs_a_target_a_wrapped_key_and_a_payload()
    {
        var validator = new MoveItemCommandValidator();
        var valid = new MoveItemCommand { Id = _item.Id, Move = Move(_shared.Id) };

        Assert.IsTrue((await validator.ValidateAsync(valid)).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(new MoveItemCommand { Id = _item.Id, Move = Move(Guid.Empty) })).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(new MoveItemCommand { Id = _item.Id, Move = Move(_shared.Id) with { EncryptedItemKey = [1, 2] } })).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(new MoveItemCommand { Id = _item.Id, Move = Move(_shared.Id) with { EncryptedPayload = [] } })).IsValid);
        Assert.IsFalse((await validator.ValidateAsync(new MoveItemCommand { Id = _item.Id, Move = Move(_shared.Id, Guid.Empty) })).IsValid);
    }
}