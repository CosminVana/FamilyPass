using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using VanaCosmin.Family.Application.Shared.Services.Interfaces;
using VanaCosmin.Family.Domain.Entities;
using IdentityRoles = VanaCosmin.Family.Common.Identity.Roles;
using Preferences = VanaCosmin.Family.Domain.Entities.UserPreferences;

namespace VanaCosmin.Family.Persistence;

public class ApplicationDbContext(DbContextOptions<ApplicationDbContext> options) : IdentityDbContext<ApplicationUser, Role, Guid, IdentityUserClaim<Guid>, UserRole, IdentityUserLogin<Guid>, IdentityRoleClaim<Guid>, IdentityUserToken<Guid>>(options), IApplicationDbContext
{
    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        ConfigureIdentity(builder);
        ConfigureAuditLog(builder);
        ConfigureEmailCounter(builder);
        ConfigureRefreshToken(builder);
        ConfigureReservedRegistrationId(builder);
        ConfigureUserKeys(builder);
        ConfigureUserPreferences(builder);
        ConfigureVault(builder);
        ConfigureVaultMember(builder);
        ConfigureFolder(builder);
        ConfigureItem(builder);
        ConfigureItemRevision(builder);
        ConfigureUserItemPreference(builder);
        ConfigureFamily(builder);
        ConfigureFamilyMember(builder);
        ConfigureFamilyInvitation(builder);
    }

    public DbSet<AuditLog> AuditLogs { get; set; }
    public DbSet<EmailCounter> EmailCounters { get; set; }
    public DbSet<RefreshToken> RefreshTokens { get; set; }
    public DbSet<ReservedRegistrationId> ReservedRegistrationIds { get; set; }
    public DbSet<UserKeys> UserKeys { get; set; }
    public DbSet<UserPreferences> UserPreferences { get; set; }
    public DbSet<Vault> Vaults { get; set; }
    public DbSet<VaultMember> VaultMembers { get; set; }
    public DbSet<Folder> Folders { get; set; }
    public DbSet<Item> Items { get; set; }
    public DbSet<ItemRevision> ItemRevisions { get; set; }
    public DbSet<UserItemPreference> UserItemPreferences { get; set; }
    public DbSet<FamilyEntity> Families { get; set; }
    public DbSet<FamilyMember> FamilyMembers { get; set; }
    public DbSet<FamilyInvitation> FamilyInvitations { get; set; }

    private const int WrappedKeyLength = 73;
    private const int ServerProtectedAccountKeyLength = 102;

    private const int SealedVaultKeyLength = 100;

    private static void ConfigureUserKeys(ModelBuilder builder) => builder.Entity<UserKeys>(entity =>
    {
        entity.HasKey(e => e.UserId);
        entity.Property(e => e.KdfSalt).HasMaxLength(16);
        entity.Property(e => e.EncryptedAccountKey).HasMaxLength(ServerProtectedAccountKeyLength);
        entity.Property(e => e.AccountKeyAuthHash).HasMaxLength(32).IsFixedLength();
        entity.Property(e => e.PublicEncryptionKey).HasMaxLength(32);
        entity.Property(e => e.PublicSigningKey).HasMaxLength(32);
        entity.Property(e => e.PublicKeySignature).HasMaxLength(64);
        entity.Property(e => e.EncryptedPrivateEncryptionKey).HasMaxLength(WrappedKeyLength);
        entity.Property(e => e.EncryptedPrivateSigningKey).HasMaxLength(WrappedKeyLength);
        entity.Property(e => e.RowVersion).IsRowVersion();
        entity.HasOne(e => e.User)
            .WithOne()
            .HasForeignKey<UserKeys>(e => e.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    });

    private static void ConfigureUserPreferences(ModelBuilder builder) => builder.Entity<UserPreferences>(entity =>
    {
        entity.HasKey(e => e.UserId);
        entity.ToTable(table =>
        {
            table.HasCheckConstraint("CK_UserPreferences_AutoLockMinutes",
                $"[AutoLockMinutes] BETWEEN {Preferences.MinAutoLockMinutes} AND {Preferences.MaxAutoLockMinutes}");
            table.HasCheckConstraint("CK_UserPreferences_ClipboardClearSeconds",
                $"[ClipboardClearSeconds] BETWEEN {Preferences.MinClipboardClearSeconds} AND {Preferences.MaxClipboardClearSeconds}");
        });
        entity.HasOne(e => e.User)
            .WithOne()
            .HasForeignKey<UserPreferences>(e => e.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    });

    private static void ConfigureVault(ModelBuilder builder) => builder.Entity<Vault>(entity =>
    {
        entity.HasKey(e => e.Id);
        entity.Property(e => e.Id).ValueGeneratedNever();
        entity.Property(e => e.RowVersion).IsRowVersion();
        entity.ToTable(table => table.HasCheckConstraint("CK_Vaults_ExactlyOneOwner",
            $"([Type] IN ({(byte)VaultType.Personal}, {(byte)VaultType.Shared}) AND [OwnerUserId] IS NOT NULL AND [OwnerFamilyId] IS NULL)" +
            $" OR ([Type] = {(byte)VaultType.Family} AND [OwnerFamilyId] IS NOT NULL AND [OwnerUserId] IS NULL)"));
        entity.HasIndex(e => e.OwnerUserId)
            .IsUnique()
            .HasFilter($"[Type] = {(byte)VaultType.Personal}")
            .HasDatabaseName("IX_Vaults_OwnerUserId_Personal");
        entity.HasIndex(e => e.OwnerFamilyId);
        entity.HasOne(e => e.OwnerFamily)
            .WithMany()
            .HasForeignKey(e => e.OwnerFamilyId)
            .OnDelete(DeleteBehavior.Restrict);
        entity.HasOne(e => e.OwnerUser)
            .WithMany()
            .HasForeignKey(e => e.OwnerUserId)
            .OnDelete(DeleteBehavior.Restrict);
    });

    private static void ConfigureFamily(ModelBuilder builder) => builder.Entity<FamilyEntity>(entity =>
    {
        entity.HasKey(e => e.Id);
        entity.Property(e => e.Name).HasMaxLength(100).IsRequired();
        entity.Property(e => e.RowVersion).IsRowVersion();
    });

    private static void ConfigureFamilyMember(ModelBuilder builder) => builder.Entity<FamilyMember>(entity =>
    {
        entity.HasKey(e => new { e.FamilyId, e.UserId });
        entity.HasIndex(e => e.UserId);
        entity.HasIndex(e => e.FamilyId)
            .IsUnique()
            .HasFilter($"[Role] = {(byte)FamilyRole.Owner}")
            .HasDatabaseName("IX_FamilyMembers_FamilyId_Owner");
        entity.HasOne(e => e.Family)
            .WithMany(f => f.Members)
            .HasForeignKey(e => e.FamilyId)
            .OnDelete(DeleteBehavior.Cascade);
        entity.HasOne(e => e.User)
            .WithMany()
            .HasForeignKey(e => e.UserId)
            .OnDelete(DeleteBehavior.Restrict);
    });

    private static void ConfigureFamilyInvitation(ModelBuilder builder) => builder.Entity<FamilyInvitation>(entity =>
    {
        entity.HasKey(e => e.Id);
        entity.Property(e => e.Email).HasMaxLength(256).IsRequired();
        entity.Property(e => e.NormalizedEmail).HasMaxLength(256).IsRequired();
        entity.HasIndex(e => e.NormalizedEmail);
        entity.Property(e => e.TokenHash).HasMaxLength(32).IsFixedLength().IsRequired();
        entity.HasIndex(e => e.TokenHash).IsUnique();
        entity.HasIndex(e => new { e.FamilyId, e.CreatedAt });
        entity.HasIndex(e => new { e.InvitedByUserId, e.AcceptedAt });
        entity.OwnsMany(e => e.PlannedVaults, planned => planned.ToJson());
        entity.HasOne(e => e.Family)
            .WithMany()
            .HasForeignKey(e => e.FamilyId)
            .OnDelete(DeleteBehavior.Cascade);
    });

    private static void ConfigureVaultMember(ModelBuilder builder) => builder.Entity<VaultMember>(entity =>
    {
        entity.HasKey(e => new { e.VaultId, e.UserId });
        entity.HasIndex(e => e.UserId);
        entity.Property(e => e.EncryptedVaultKey).HasMaxLength(SealedVaultKeyLength);
        entity.Property(e => e.GrantSignature).HasMaxLength(64);
        entity.Property(e => e.RowVersion).IsRowVersion();
        entity.HasOne(e => e.Vault)
            .WithMany(v => v.Members)
            .HasForeignKey(e => e.VaultId)
            .OnDelete(DeleteBehavior.Cascade);
        entity.HasOne(e => e.User)
            .WithMany()
            .HasForeignKey(e => e.UserId)
            .OnDelete(DeleteBehavior.Restrict);
    });

    private static void ConfigureItem(ModelBuilder builder) => builder.Entity<Item>(entity =>
    {
        entity.HasKey(e => e.Id);
        entity.Property(e => e.Id).ValueGeneratedNever();
        entity.Property(e => e.EncryptedItemKey).HasMaxLength(WrappedKeyLength);
        entity.Property(e => e.RowVersion).IsRowVersion();
        entity.HasIndex(e => new { e.VaultId, e.DeletedAt });
        entity.HasOne(e => e.Vault)
            .WithMany()
            .HasForeignKey(e => e.VaultId)
            .OnDelete(DeleteBehavior.Cascade);
        entity.HasOne(e => e.Folder)
            .WithMany()
            .HasForeignKey(e => e.FolderId)
            .OnDelete(DeleteBehavior.NoAction);
    });

    private static void ConfigureFolder(ModelBuilder builder) => builder.Entity<Folder>(entity =>
    {
        entity.HasKey(e => e.Id);
        entity.Property(e => e.Id).ValueGeneratedNever();
        entity.Property(e => e.RowVersion).IsRowVersion();
        entity.HasOne(e => e.Vault)
            .WithMany()
            .HasForeignKey(e => e.VaultId)
            .OnDelete(DeleteBehavior.Cascade);
        entity.HasOne(e => e.ParentFolder)
            .WithMany()
            .HasForeignKey(e => e.ParentFolderId)
            .OnDelete(DeleteBehavior.NoAction);
    });

    private static void ConfigureItemRevision(ModelBuilder builder) => builder.Entity<ItemRevision>(entity =>
    {
        entity.HasKey(e => new { e.ItemId, e.Revision });
        entity.HasOne(e => e.Item)
            .WithMany(i => i.Revisions)
            .HasForeignKey(e => e.ItemId)
            .OnDelete(DeleteBehavior.Cascade);
    });

    private static void ConfigureUserItemPreference(ModelBuilder builder) => builder.Entity<UserItemPreference>(entity =>
    {
        entity.HasKey(e => new { e.UserId, e.ItemId });
        entity.HasIndex(e => e.ItemId);
        entity.HasOne(e => e.Item)
            .WithMany()
            .HasForeignKey(e => e.ItemId)
            .OnDelete(DeleteBehavior.Cascade);
        entity.HasOne(e => e.User)
            .WithMany()
            .HasForeignKey(e => e.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    });

    private static void ConfigureRefreshToken(ModelBuilder builder) => builder.Entity<RefreshToken>(entity =>
    {
        entity.HasKey(e => e.Id);
        entity.Property(e => e.TokenHash).HasMaxLength(32).IsFixedLength();
        entity.HasIndex(e => e.TokenHash).IsUnique();
        entity.Property(e => e.ReplacedByTokenHash).HasMaxLength(32).IsFixedLength().IsConcurrencyToken();
        entity.Property(e => e.RevokedAt).IsConcurrencyToken();
        entity.Property(e => e.DeviceHash).HasMaxLength(32).IsFixedLength();
        entity.Property(e => e.DeviceName).HasMaxLength(100);
        entity.Property(e => e.UserAgent).HasMaxLength(512);
        entity.Property(e => e.IpAddress).HasMaxLength(45);
        entity.Property(e => e.SecurityStamp).HasMaxLength(256);
        entity.HasIndex(e => e.SessionId);
        entity.HasIndex(e => new { e.UserId, e.ExpiresAt });
        entity.HasOne(e => e.User)
            .WithMany()
            .HasForeignKey(e => e.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    });

    private static void ConfigureEmailCounter(ModelBuilder builder) => builder.Entity<EmailCounter>(entity =>
    {
        entity.HasKey(e => new { e.Name, e.UserId });
        entity.Property(e => e.Name).HasMaxLength(100);
        entity.HasIndex(e => e.EndsAt);
    });

    private static void ConfigureReservedRegistrationId(ModelBuilder builder) => builder.Entity<ReservedRegistrationId>(entity =>
    {
        entity.HasKey(e => e.Id);
        entity.Property(e => e.Id).ValueGeneratedNever();
        entity.Property(e => e.EmailHash).HasMaxLength(32).IsFixedLength();
        entity.HasIndex(e => e.ExpiresAt);
    });

    private static void ConfigureAuditLog(ModelBuilder builder) => builder.Entity<AuditLog>(entity =>
    {
        entity.HasKey(e => e.Id);
        entity.Property(e => e.IpAddress).HasMaxLength(45);
        entity.Property(e => e.UserAgent).HasMaxLength(512);
        entity.Property(e => e.Details).HasMaxLength(4000);
        entity.HasIndex(e => new { e.ActorUserId, e.Timestamp });
        entity.HasIndex(e => new { e.TargetType, e.TargetId, e.Timestamp });
        entity.HasIndex(e => new { e.VaultId, e.Timestamp });
        entity.HasIndex(e => new { e.DestinationVaultId, e.Timestamp });
    });

    private static void ConfigureIdentity(ModelBuilder builder)
    {
        builder.Entity<ApplicationUser>().Property(u => u.DisplayName).HasMaxLength(100);
        builder.Entity<ApplicationUser>().Property(u => u.PendingEmail).HasMaxLength(256);
        builder.Entity<ApplicationUser>().HasMany(a => a.UserRoles)
            .WithOne(ur => ur.User)
            .HasForeignKey(a => a.UserId);

        builder.Entity<Role>().HasMany(a => a.UserRoles)
            .WithOne(ur => ur.Role)
            .HasForeignKey(a => a.RoleId);

        builder.Entity<Role>().HasData(
            new Role { Id = Guid.Parse("dcf22fa8-3a92-4eef-9ef3-ae3019a3b155"), Name = IdentityRoles.GlobalAdministrator, NormalizedName = IdentityRoles.GlobalAdministrator.ToUpperInvariant(), ConcurrencyStamp = "dcf22fa8-3a92-4eef-9ef3-ae3019a3b155" },
            new Role { Id = Guid.Parse("c08bc6cb-71a6-41ee-911e-1c6ab77b511a"), Name = IdentityRoles.Administrator, NormalizedName = IdentityRoles.Administrator.ToUpperInvariant(), ConcurrencyStamp = "c08bc6cb-71a6-41ee-911e-1c6ab77b511a" },
            new Role { Id = Guid.Parse("7033a031-dce4-4857-976f-3fa36e03d164"), Name = IdentityRoles.User, NormalizedName = IdentityRoles.User.ToUpperInvariant(), ConcurrencyStamp = "7033a031-dce4-4857-976f-3fa36e03d164" }
        );
    }

    async Task IApplicationDbContext.SaveChangesAsync(CancellationToken cancellationToken)
    {
        await SaveChangesAsync(cancellationToken);
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        foreach (var (member, vaultType, owner) in AddedMembers())
        {
            if (vaultType is null)
            {
                var stored = Vaults.AsNoTracking()
                    .Where(v => v.Id == member.VaultId)
                    .Select(v => new { v.Type, v.OwnerUserId })
                    .SingleOrDefault();
                EnsureNotSharingPersonalVault(member, stored?.Type, stored?.OwnerUserId);
            }
            else
            {
                EnsureNotSharingPersonalVault(member, vaultType, owner);
            }
        }

        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override async Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        foreach (var (member, vaultType, owner) in AddedMembers())
        {
            if (vaultType is null)
            {
                var stored = await Vaults.AsNoTracking()
                    .Where(v => v.Id == member.VaultId)
                    .Select(v => new { v.Type, v.OwnerUserId })
                    .SingleOrDefaultAsync(cancellationToken);
                EnsureNotSharingPersonalVault(member, stored?.Type, stored?.OwnerUserId);
            }
            else
            {
                EnsureNotSharingPersonalVault(member, vaultType, owner);
            }
        }

        return await base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    private List<(VaultMember Member, VaultType? VaultType, Guid? Owner)> AddedMembers() =>
        [.. ChangeTracker.Entries<VaultMember>()
            .Where(e => e.State == EntityState.Added)
            .Select(e =>
            {
                var vault = ChangeTracker.Entries<Vault>().FirstOrDefault(v => v.Entity.Id == e.Entity.VaultId)?.Entity;
                return (e.Entity, vault?.Type, vault?.OwnerUserId);
            })];

    private static void EnsureNotSharingPersonalVault(VaultMember member, VaultType? vaultType, Guid? owner)
    {
        if (vaultType == VaultType.Personal && member.UserId != owner)
            throw new InvalidOperationException("A personal vault can't be shared.");
    }

    Task<IDbContextTransaction> IApplicationDbContext.BeginTransactionAsync(CancellationToken cancellationToken) =>
        Database.BeginTransactionAsync(cancellationToken);
}