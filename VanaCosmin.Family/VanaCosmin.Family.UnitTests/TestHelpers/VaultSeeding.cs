using System.Security.Cryptography;
using VanaCosmin.Family.Domain.Entities;
using VanaCosmin.Family.Persistence;

namespace VanaCosmin.Family.UnitTests.TestHelpers;

public static class VaultSeeding
{
    public static Guid AddUser(this ApplicationDbContext context, string email, bool emailConfirmed = true)
    {
        var id = Guid.NewGuid();
        context.Users.Add(new ApplicationUser
        {
            Id = id,
            UserName = email,
            NormalizedUserName = email.ToUpperInvariant(),
            Email = email,
            NormalizedEmail = email.ToUpperInvariant(),
            EmailConfirmed = emailConfirmed,
        });
        context.SaveChanges();
        return id;
    }

    public static UserKeys AddUserKeys(this ApplicationDbContext context, Guid userId)
    {
        var keys = new UserKeys
        {
            UserId = userId,
            KdfAlgorithm = KdfAlgorithm.Argon2id,
            KdfSalt = RandomNumberGenerator.GetBytes(16),
            KdfMemoryKiB = 64 * 1024,
            KdfIterations = 3,
            EncryptedAccountKey = TestServerKey.Protect(userId, CryptoBlobFactory.WrappedKey()),
            AccountKeyAuthHash = RandomNumberGenerator.GetBytes(32),
            AccountKeyVersion = 1,
            MasterPasswordVersion = 1,
            PublicEncryptionKey = RandomNumberGenerator.GetBytes(32),
            PublicSigningKey = RandomNumberGenerator.GetBytes(32),
            PublicKeySignature = RandomNumberGenerator.GetBytes(64),
            EncryptedPrivateEncryptionKey = CryptoBlobFactory.WrappedKey(),
            EncryptedPrivateSigningKey = CryptoBlobFactory.WrappedKey(),
        };
        context.UserKeys.Add(keys);
        context.SaveChanges();
        return keys;
    }

    public static Vault AddVault(this ApplicationDbContext context, Guid owner, params Member[] members)
    {
        var vault = new Vault
        {
            Id = Guid.NewGuid(),
            Type = VaultType.Shared,
            OwnerUserId = owner,
            EncryptedMetadata = CryptoBlobFactory.Create(256),
            EncryptedRoster = CryptoBlobFactory.Create(256),
            RosterVersion = 1,
            CurrentKeyVersion = 1,
        };
        context.Vaults.Add(vault);
        foreach (var member in members.Prepend(new Member(owner, VaultPermission.Manage)))
            context.VaultMembers.Add(new VaultMember
            {
                VaultId = vault.Id,
                UserId = member.UserId,
                Permission = member.Permission,
                Status = member.Status,
                InvitedByUserId = owner,
                KeyVersion = 1,
                WrapType = WrapType.AccountKey,
                EncryptedVaultKey = CryptoBlobFactory.WrappedKey(),
                ExpiresAt = member.ExpiresAt,
            });
        context.SaveChanges();
        return vault;
    }

    public static Folder AddFolder(this ApplicationDbContext context, Guid vaultId, Guid? parentId = null)
    {
        var folder = new Folder
        {
            Id = Guid.NewGuid(),
            VaultId = vaultId,
            ParentFolderId = parentId,
            EncryptedName = CryptoBlobFactory.Create(256),
            KeyVersion = 1,
        };
        context.Folders.Add(folder);
        context.SaveChanges();
        return folder;
    }

    public static FamilyEntity AddFamily(this ApplicationDbContext context, Guid owner, params FamilyPerson[] people)
    {
        var family = new FamilyEntity { Id = Guid.NewGuid(), Name = "The Testers", CreatedByUserId = owner, CreatedAt = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc) };
        context.Families.Add(family);
        foreach (var person in people.Prepend(new FamilyPerson(owner, FamilyRole.Owner)))
            context.FamilyMembers.Add(new FamilyMember
            {
                FamilyId = family.Id,
                UserId = person.UserId,
                Role = person.Role,
                Status = person.Status,
                InvitedByUserId = owner,
                InvitedAt = family.CreatedAt,
                JoinedAt = person.Status == FamilyMemberStatus.Accepted ? family.CreatedAt : null,
            });
        context.SaveChanges();
        return family;
    }

    public static Vault AddFamilyVault(this ApplicationDbContext context, Guid familyId, Guid manager, params Member[] members)
    {
        var vault = context.AddVault(manager, members);
        vault.Type = VaultType.Family;
        vault.OwnerUserId = null;
        vault.OwnerFamilyId = familyId;
        context.SaveChanges();
        return vault;
    }

    public sealed record FamilyPerson(Guid UserId, FamilyRole Role = FamilyRole.Member, FamilyMemberStatus Status = FamilyMemberStatus.Accepted);

    public sealed record Member(Guid UserId, VaultPermission Permission, VaultMemberStatus Status = VaultMemberStatus.Active, DateTime? ExpiresAt = null);
}