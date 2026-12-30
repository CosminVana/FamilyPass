using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using NSubstitute;
using VanaCosmin.Family.Application.Authentication.Services;
using VanaCosmin.Family.Application.Families.Services;
using VanaCosmin.Family.Application.Mediator;
using VanaCosmin.Family.Application.Mediator.CQRS;
using VanaCosmin.Family.Application.Shared.Audit;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Application.Vaults;
using VanaCosmin.Family.Application.Vaults.Commands.CreateVault;
using VanaCosmin.Family.Application.Vaults.Commands.DeleteVault;
using VanaCosmin.Family.Application.Vaults.Commands.UpdateVaultMetadata;
using VanaCosmin.Family.Application.Vaults.Dto;
using VanaCosmin.Family.Application.Vaults.Queries.GetVault;
using VanaCosmin.Family.Application.Vaults.Queries.GetVaultMembers;
using VanaCosmin.Family.Application.Vaults.Queries.GetVaults;
using VanaCosmin.Family.Application.Vaults.Services;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;
using VanaCosmin.Family.UnitTests.TestHelpers;

namespace VanaCosmin.Family.UnitTests.Integration.Vaults;

[TestClass]
public sealed class VaultHandlersTests : IDisposable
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

    public VaultHandlersTests()
    {
        _context = _factory.CreateContext();
        _owner = _context.AddUser("owner@example.com");
        _editor = _context.AddUser("editor@example.com");
        _viewer = _context.AddUser("viewer@example.com");
        _stranger = _context.AddUser("stranger@example.com");
        _vault = _context.AddVault(_owner,
            new VaultSeeding.Member(_editor, VaultPermission.Edit),
            new VaultSeeding.Member(_viewer, VaultPermission.View));
    }

    public void Dispose()
    {
        _context.Dispose();
        _factory.Dispose();
    }

    private VaultAccessService Access(ApplicationDbContext context) => new(context, _time);

    private static TCommand As<TCommand, TResult>(TCommand command, Guid user) where TCommand : BaseCommand<TResult>
    {
        command.SetExecutingUser(TestCurrentUser.Create(user));
        return command;
    }

    private static TQuery Asking<TQuery, TResult>(TQuery query, Guid user) where TQuery : BaseQuery<TResult>
    {
        query.SetExecutingUser(TestCurrentUser.Create(user));
        return query;
    }

    private static CreateVaultDto NewVault(Guid? id = null) => new()
    {
        Id = id ?? Guid.NewGuid(),
        Type = VaultType.Shared,
        EncryptedMetadata = CryptoBlobFactory.Create(256),
        EncryptedRoster = CryptoBlobFactory.Create(256),
        RosterVersion = 1,
        OwnVaultKey = CryptoBlobFactory.WrappedKey(),
    };

    private async Task<CommandResponse<VaultDto>> CreateAsync(Guid user, CreateVaultDto dto, ApplicationDbContext? context = null)
    {
        context ??= _context;
        var response = await new CreateVaultCommandHandler(context, new FamilyAccessService(context), _audit, new RegistrationIdReservations(new MemoryCache(new MemoryCacheOptions())), _time)
            .Handle(As<CreateVaultCommand, CommandResponse<VaultDto>?>(new CreateVaultCommand { Vault = dto }, user), CancellationToken.None);
        return response!;
    }

    private Task<VaultDto?> GetAsync(Guid user, Guid vaultId) =>
        new GetVaultQueryHandler(_context, Access(_context), _time)
            .Handle(Asking<GetVaultQuery, VaultDto?>(new GetVaultQuery { Id = vaultId }, user), CancellationToken.None);

    private Task<VaultMemberDto[]?> MembersAsync(Guid user, Guid vaultId) =>
        new GetVaultMembersQueryHandler(_context, Access(_context), _time)
            .Handle(Asking<GetVaultMembersQuery, VaultMemberDto[]?>(new GetVaultMembersQuery { VaultId = vaultId }, user), CancellationToken.None);

    private Task<CommandResponse<VaultDto>?> RenameAsync(Guid user, Guid vaultId, byte[] rowVersion, int keyVersion = 1, ApplicationDbContext? context = null)
    {
        context ??= _context;
        var command = new UpdateVaultMetadataCommand
        {
            Id = vaultId,
            Metadata = new VaultMetadataUpdateDto
            {
                EncryptedMetadata = CryptoBlobFactory.Create(512),
                KeyVersion = keyVersion,
                RowVersion = rowVersion,
            },
        };
        return new UpdateVaultMetadataCommandHandler(context, Access(context), _audit, _time)
            .Handle(As<UpdateVaultMetadataCommand, CommandResponse<VaultDto>?>(command, user), CancellationToken.None);
    }

    private Task<CommandResponse?> DeleteAsync(Guid user, Guid vaultId, ApplicationDbContext? context = null)
    {
        context ??= _context;
        return new DeleteVaultCommandHandler(context, Access(context), _audit)
            .Handle(As<DeleteVaultCommand, CommandResponse?>(new DeleteVaultCommand { Id = vaultId }, user), CancellationToken.None);
    }

    private async Task<byte[]> RowVersionAsync(Guid vaultId)
    {
        await using var fresh = _factory.CreateContext();
        return await fresh.Vaults.Where(v => v.Id == vaultId).Select(v => v.RowVersion).SingleAsync();
    }

    private static string Errors(CommandResponse? response) =>
        response?.Errors is null ? string.Empty : string.Join("; ", response.Errors.SelectMany(e => e.Value.Select(v => $"{e.Key}: {v}")));

    [TestMethod]
    public async Task Creating_a_vault_makes_the_caller_its_owner_and_active_manager()
    {
        var dto = NewVault();

        var response = await CreateAsync(_stranger, dto);

        Assert.IsTrue(response.IsValid, Errors(response));
        var created = response.Result!;
        Assert.AreEqual(dto.Id, created.Id);
        Assert.AreEqual(VaultType.Shared, created.Type);
        Assert.AreEqual(_stranger, created.OwnerUserId);
        Assert.AreEqual(1, created.RosterVersion);
        Assert.AreEqual(1, created.CurrentKeyVersion);
        Assert.AreEqual(1, created.MemberCount);
        Assert.AreEqual(VaultPermission.Manage, created.Membership.Permission);
        Assert.AreEqual(VaultMemberStatus.Active, created.Membership.Status);
        Assert.AreEqual(WrapType.AccountKey, created.Membership.WrapType);
        CollectionAssert.AreEqual(dto.OwnVaultKey, created.Membership.EncryptedVaultKey);
        CollectionAssert.AreEqual(dto.EncryptedMetadata, created.EncryptedMetadata);
        CollectionAssert.AreEqual(dto.EncryptedRoster, created.EncryptedRoster);
        Assert.AreEqual(8, created.RowVersion.Length);

        var member = await _context.VaultMembers.AsNoTracking().SingleAsync(m => m.VaultId == dto.Id);
        Assert.AreEqual(_stranger, member.UserId);
        Assert.AreEqual(_stranger, member.InvitedByUserId);
        Assert.AreEqual(1, member.KeyVersion);
        await _audit.Received(1).LogAsync(AuditAction.VaultCreated, AuditTargetType.Vault, dto.Id,
            Arg.Is<VaultAuditDetails>(d => d.VaultType == "Shared"), _stranger, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task A_vault_ID_that_is_taken_is_a_conflict()
    {
        var response = await CreateAsync(_stranger, NewVault(_vault.Id));

        Assert.IsFalse(response.IsValid);
        Assert.IsTrue(response.Errors!.ContainsKey(VaultErrors.ConflictKey));
        Assert.AreEqual(3, await _context.VaultMembers.CountAsync(m => m.VaultId == _vault.Id));
    }

    [TestMethod]
    public async Task Losing_the_race_for_a_vault_ID_is_a_conflict()
    {
        var dto = NewVault();
        await using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            other.Vaults.Add(new Vault
            {
                Id = dto.Id,
                Type = VaultType.Shared,
                OwnerUserId = _owner,
                EncryptedMetadata = CryptoBlobFactory.Create(256),
                EncryptedRoster = CryptoBlobFactory.Create(256),
                RosterVersion = 1,
                CurrentKeyVersion = 1,
            });
            other.SaveChanges();
        });

        var response = await CreateAsync(_stranger, dto, racing);

        Assert.IsFalse(response.IsValid);
        Assert.IsTrue(response.Errors!.ContainsKey(VaultErrors.ConflictKey));
    }

    [TestMethod]
    public async Task Every_active_member_reads_the_vault_and_its_members()
    {
        _time.Advance(TimeSpan.FromMinutes(1));
        var invited = _context.AddUser("invited@example.com");
        var expired = _context.AddUser("expired@example.com");
        _context.VaultMembers.AddRange(
            new VaultMember { VaultId = _vault.Id, UserId = invited, Permission = VaultPermission.View, Status = VaultMemberStatus.Invited, InvitedByUserId = _owner, KeyVersion = 1, WrapType = WrapType.AccountKey },
            new VaultMember { VaultId = _vault.Id, UserId = expired, Permission = VaultPermission.View, Status = VaultMemberStatus.Active, InvitedByUserId = _owner, KeyVersion = 1, WrapType = WrapType.AccountKey, EncryptedVaultKey = CryptoBlobFactory.WrappedKey(), ExpiresAt = _time.GetUtcNow().UtcDateTime });
        await _context.SaveChangesAsync();

        foreach (var user in new[] { _owner, _editor, _viewer })
        {
            var vault = await GetAsync(user, _vault.Id);
            Assert.IsNotNull(vault);
            Assert.AreEqual(4, vault.MemberCount);

            var members = await MembersAsync(user, _vault.Id);
            Assert.IsNotNull(members);
            CollectionAssert.AreEquivalent(new[] { _owner, _editor, _viewer, invited }, members.Select(m => m.UserId).ToArray());
        }

        var viewer = (await MembersAsync(_owner, _vault.Id))!.Single(m => m.UserId == _viewer);
        Assert.AreEqual("viewer@example.com", viewer.Email);
        Assert.AreEqual(VaultPermission.View, viewer.Permission);
        Assert.AreEqual(VaultMemberStatus.Active, viewer.Status);
        Assert.AreEqual(VaultMemberStatus.Invited, (await MembersAsync(_owner, _vault.Id))!.Single(m => m.UserId == invited).Status);
    }

    [TestMethod]
    public async Task Strangers_invited_users_and_expired_members_get_nothing()
    {
        var invited = _context.AddUser("invited@example.com");
        var expired = _context.AddUser("expired@example.com");
        _context.VaultMembers.AddRange(
            new VaultMember { VaultId = _vault.Id, UserId = invited, Permission = VaultPermission.Manage, Status = VaultMemberStatus.Invited, InvitedByUserId = _owner, KeyVersion = 1, WrapType = WrapType.AccountKey },
            new VaultMember { VaultId = _vault.Id, UserId = expired, Permission = VaultPermission.Manage, Status = VaultMemberStatus.Active, InvitedByUserId = _owner, KeyVersion = 1, WrapType = WrapType.AccountKey, EncryptedVaultKey = CryptoBlobFactory.WrappedKey(), ExpiresAt = _time.GetUtcNow().UtcDateTime });
        await _context.SaveChangesAsync();

        foreach (var user in new[] { _stranger, invited, expired })
        {
            Assert.IsNull(await GetAsync(user, _vault.Id));
            Assert.IsNull(await MembersAsync(user, _vault.Id));
            Assert.IsNull(await RenameAsync(user, _vault.Id, await RowVersionAsync(_vault.Id)));
            Assert.IsNull(await DeleteAsync(user, _vault.Id));
        }

        Assert.IsNull(await GetAsync(_owner, Guid.NewGuid()));
    }

    [TestMethod]
    public async Task The_vault_list_counts_members()
    {
        var vaults = await new GetVaultsQueryHandler(_context, new FamilyAccessService(_context), _time)
            .Handle(Asking<GetVaultsQuery, VaultDto[]?>(new GetVaultsQuery(), _viewer), CancellationToken.None);

        var vault = vaults!.Single();
        Assert.AreEqual(3, vault.MemberCount);
        Assert.AreEqual(VaultPermission.View, vault.Membership.Permission);
        Assert.AreEqual(8, vault.RowVersion.Length);
    }

    [TestMethod]
    public async Task Managers_rename_and_get_the_new_row_version()
    {
        var before = await RowVersionAsync(_vault.Id);

        var response = await RenameAsync(_owner, _vault.Id, before);

        Assert.IsNotNull(response);
        Assert.IsTrue(response.IsValid, Errors(response));
        CollectionAssert.AreNotEqual(before, response.Result!.RowVersion);
        CollectionAssert.AreEqual(await RowVersionAsync(_vault.Id), response.Result.RowVersion);
        Assert.AreEqual(512 + CryptoBlobFactory.Overhead, response.Result.EncryptedMetadata.Length);
        await _audit.Received(1).LogAsync(AuditAction.VaultUpdated, AuditTargetType.Vault, _vault.Id,
            Arg.Any<VaultAuditDetails>(), _owner, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task Editors_and_viewers_cannot_rename_or_delete()
    {
        var rowVersion = await RowVersionAsync(_vault.Id);

        foreach (var user in new[] { _editor, _viewer })
        {
            await Assert.ThrowsAsync<ForbiddenException>(() => RenameAsync(user, _vault.Id, rowVersion));
            await Assert.ThrowsAsync<ForbiddenException>(() => DeleteAsync(user, _vault.Id));
        }

        Assert.AreEqual(1, await _context.Vaults.CountAsync());
    }

    [TestMethod]
    public async Task A_stale_row_version_is_a_conflict_with_the_vault_as_it_is_now()
    {
        var stale = await RowVersionAsync(_vault.Id);
        Assert.IsTrue((await RenameAsync(_owner, _vault.Id, stale))!.IsValid);

        var response = await RenameAsync(_owner, _vault.Id, stale);

        Assert.IsNotNull(response);
        Assert.IsFalse(response.IsValid);
        Assert.IsTrue(response.Errors!.ContainsKey(VaultErrors.ConflictKey));
        CollectionAssert.AreEqual(await RowVersionAsync(_vault.Id), response.Result!.RowVersion);
    }

    [TestMethod]
    public async Task A_change_between_read_and_write_is_a_conflict()
    {
        var rowVersion = await RowVersionAsync(_vault.Id);
        await using var racing = new RacingContext(_factory.Options, () =>
        {
            using var other = _factory.CreateContext();
            other.Vaults.Single(v => v.Id == _vault.Id).RosterVersion = 2;
            other.SaveChanges();
        });

        var response = await RenameAsync(_owner, _vault.Id, rowVersion, context: racing);

        Assert.IsNotNull(response);
        Assert.IsTrue(response.Errors!.ContainsKey(VaultErrors.ConflictKey));
        Assert.AreEqual(2, response.Result!.RosterVersion);
    }

    [TestMethod]
    public async Task Metadata_under_an_old_key_version_is_refused()
    {
        var response = await RenameAsync(_owner, _vault.Id, await RowVersionAsync(_vault.Id), keyVersion: 2);

        Assert.IsNotNull(response);
        Assert.IsTrue(response.Errors!.ContainsKey(nameof(VaultMetadataUpdateDto.KeyVersion)));
    }

    [TestMethod]
    public async Task Deleting_a_vault_deletes_everything_in_it_and_nothing_else()
    {
        var other = _context.AddVault(_stranger);
        var folder = _context.AddFolder(_vault.Id);
        var child = _context.AddFolder(_vault.Id, folder.Id);
        var item = AddItem(_vault.Id, child.Id);
        var trashed = AddItem(_vault.Id, null, deleted: true);
        var kept = AddItem(other.Id, null);
        _context.ItemRevisions.Add(new ItemRevision { ItemId = item, Revision = 1, EncryptedPayload = CryptoBlobFactory.Create(256), CreatedByUserId = _owner });
        _context.UserItemPreferences.AddRange(
            new UserItemPreference { UserId = _viewer, ItemId = item, IsFavorite = true },
            new UserItemPreference { UserId = _stranger, ItemId = kept, IsFavorite = true });
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();

        var response = await DeleteAsync(_owner, _vault.Id);

        Assert.IsNotNull(response);
        Assert.IsTrue(response.IsValid, Errors(response));
        await using var fresh = _factory.CreateContext();
        Assert.AreEqual(other.Id, await fresh.Vaults.Select(v => v.Id).SingleAsync());
        Assert.AreEqual(0, await fresh.VaultMembers.CountAsync(m => m.VaultId == _vault.Id));
        Assert.AreEqual(0, await fresh.Folders.CountAsync());
        Assert.AreEqual(kept, await fresh.Items.Select(i => i.Id).SingleAsync());
        Assert.AreEqual(0, await fresh.ItemRevisions.CountAsync());
        Assert.AreEqual(kept, await fresh.UserItemPreferences.Select(p => p.ItemId).SingleAsync());
        Assert.AreNotEqual(Guid.Empty, trashed);
        await _audit.Received(1).LogAsync(AuditAction.VaultDeleted, AuditTargetType.Vault, _vault.Id,
            Arg.Is<VaultAuditDetails>(d => d.VaultType == "Shared"), _owner, Arg.Any<CancellationToken>());
    }

    [TestMethod]
    public async Task The_owner_deletes_their_personal_vault()
    {
        var personal = new Vault
        {
            Id = Guid.NewGuid(),
            Type = VaultType.Personal,
            OwnerUserId = _stranger,
            EncryptedMetadata = CryptoBlobFactory.Create(256),
            EncryptedRoster = CryptoBlobFactory.Create(256),
            RosterVersion = 1,
            CurrentKeyVersion = 1,
        };
        _context.Vaults.Add(personal);
        _context.VaultMembers.Add(new VaultMember { VaultId = personal.Id, UserId = _stranger, Permission = VaultPermission.Manage, Status = VaultMemberStatus.Active, InvitedByUserId = _stranger, KeyVersion = 1, WrapType = WrapType.AccountKey, EncryptedVaultKey = CryptoBlobFactory.WrappedKey() });
        await _context.SaveChangesAsync();
        _context.ChangeTracker.Clear();

        var response = await DeleteAsync(_stranger, personal.Id);

        Assert.IsTrue(response!.IsValid, Errors(response));
        Assert.IsFalse(await _context.Vaults.AnyAsync(v => v.Id == personal.Id));
    }

    [TestMethod]
    public async Task A_personal_vault_with_a_foreign_manager_row_is_not_deleted()
    {
        var personal = new Vault
        {
            Id = Guid.NewGuid(),
            Type = VaultType.Personal,
            OwnerUserId = _stranger,
            EncryptedMetadata = CryptoBlobFactory.Create(256),
            EncryptedRoster = CryptoBlobFactory.Create(256),
            RosterVersion = 1,
            CurrentKeyVersion = 1,
        };
        _context.Vaults.Add(personal);
        await _context.SaveChangesAsync();
        await _context.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT INTO VaultMembers (VaultId, UserId, Permission, Status, InvitedByUserId, KeyVersion, WrapType, CreatedAt, RowVersion) VALUES ({personal.Id}, {_owner}, {(byte)VaultPermission.Manage}, {(byte)VaultMemberStatus.Active}, {_owner}, 1, {(byte)WrapType.AccountKey}, {DateTime.UtcNow}, {new byte[8]})");
        _context.ChangeTracker.Clear();

        await Assert.ThrowsAsync<ForbiddenException>(() => DeleteAsync(_owner, personal.Id));
        Assert.IsTrue(await _context.Vaults.AnyAsync(v => v.Id == personal.Id));
    }

    private Guid AddItem(Guid vaultId, Guid? folderId, bool deleted = false)
    {
        var id = Guid.NewGuid();
        _context.Items.Add(new Item
        {
            Id = id,
            VaultId = vaultId,
            FolderId = folderId,
            EncryptedItemKey = CryptoBlobFactory.WrappedKey(),
            ItemKeyVaultKeyVersion = 1,
            EncryptedPayload = CryptoBlobFactory.Create(256),
            Revision = 1,
            CreatedByUserId = _owner,
            UpdatedByUserId = _owner,
            DeletedAt = deleted ? DateTime.UtcNow : null,
        });
        _context.SaveChanges();
        return id;
    }
}