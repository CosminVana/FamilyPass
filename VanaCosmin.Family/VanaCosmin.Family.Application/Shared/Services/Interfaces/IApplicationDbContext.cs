using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Shared.Services.Interfaces;

public interface IApplicationDbContext
{
    DbSet<AuditLog> AuditLogs { get; set; }
    DbSet<EmailCounter> EmailCounters { get; set; }
    DbSet<RefreshToken> RefreshTokens { get; set; }
    DbSet<ReservedRegistrationId> ReservedRegistrationIds { get; set; }
    DbSet<UserKeys> UserKeys { get; set; }
    DbSet<UserPreferences> UserPreferences { get; set; }
    DbSet<Vault> Vaults { get; set; }
    DbSet<VaultMember> VaultMembers { get; set; }
    DbSet<Folder> Folders { get; set; }
    DbSet<Item> Items { get; set; }
    DbSet<ItemRevision> ItemRevisions { get; set; }
    DbSet<UserItemPreference> UserItemPreferences { get; set; }
    DbSet<FamilyEntity> Families { get; set; }
    DbSet<FamilyMember> FamilyMembers { get; set; }
    DbSet<FamilyInvitation> FamilyInvitations { get; set; }

    Task SaveChangesAsync(CancellationToken cancellationToken);

    Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken cancellationToken);
}