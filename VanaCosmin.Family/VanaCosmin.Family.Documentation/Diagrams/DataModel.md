# Data Model

## Entity Relationship Diagram

```mermaid
erDiagram
    AspNetUsers {
        uniqueidentifier Id PK
        nvarchar UserName
        nvarchar Email
        bit EmailConfirmed
        nvarchar PasswordHash
        nvarchar SecurityStamp
        datetimeoffset LockoutEnd
        int AccessFailedCount
        nvarchar FirstName
        nvarchar LastName
        nvarchar DisplayName
        datetime2 CreatedAt
        nvarchar PendingEmail
        datetime2 PendingEmailRequestedAt
    }

    AuditLogs {
        uniqueidentifier Id PK
        uniqueidentifier ActorUserId
        int Action "see AuditAction"
        int TargetType "0=NotSet | 1=User | 2=Session | 3=Item | 4=Folder | 5=Vault | 6=Family"
        uniqueidentifier TargetId
        uniqueidentifier VaultId
        uniqueidentifier DestinationVaultId
        datetime2 Timestamp
        nvarchar IpAddress
        nvarchar UserAgent
        nvarchar Details
    }

    EmailCounters {
        nvarchar Name PK
        uniqueidentifier UserId PK
        datetime2 EndsAt
        int Count
    }

    Folders {
        uniqueidentifier Id PK
        uniqueidentifier VaultId FK
        uniqueidentifier ParentFolderId FK
        varbinary EncryptedName
        int KeyVersion
        rowversion RowVersion
    }

    ItemRevisions {
        uniqueidentifier ItemId PK, FK
        int Revision PK
        varbinary EncryptedPayload
        uniqueidentifier CreatedByUserId
        datetime2 CreatedAt
    }

    Items {
        uniqueidentifier Id PK
        uniqueidentifier VaultId FK
        uniqueidentifier FolderId FK
        varbinary EncryptedItemKey
        int ItemKeyVaultKeyVersion
        varbinary EncryptedPayload
        int Revision
        uniqueidentifier CreatedByUserId
        uniqueidentifier UpdatedByUserId
        datetime2 CreatedAt
        datetime2 UpdatedAt
        datetime2 DeletedAt
        uniqueidentifier DeletedByUserId
        rowversion RowVersion
    }

    RefreshTokens {
        uniqueidentifier Id PK
        uniqueidentifier UserId FK
        binary TokenHash
        uniqueidentifier SessionId
        nvarchar DeviceName
        nvarchar UserAgent
        nvarchar IpAddress
        binary DeviceHash
        nvarchar SecurityStamp
        datetime2 SessionStartedAt
        datetime2 CreatedAt
        datetime2 LastUsedAt
        datetime2 ExpiresAt
        datetime2 RevokedAt
        binary ReplacedByTokenHash
    }

    ReservedRegistrationIds {
        uniqueidentifier Id PK
        binary EmailHash
        datetime2 ExpiresAt
    }

    UserKeys {
        uniqueidentifier UserId PK, FK
        tinyint KdfAlgorithm "1=Argon2id"
        varbinary KdfSalt
        int KdfMemoryKiB
        int KdfIterations
        varbinary EncryptedAccountKey
        binary AccountKeyAuthHash
        int AccountKeyVersion
        datetime2 AccountKeyCreatedAt
        int MasterPasswordVersion
        varbinary PublicEncryptionKey
        varbinary PublicSigningKey
        varbinary PublicKeySignature
        varbinary EncryptedPrivateEncryptionKey
        varbinary EncryptedPrivateSigningKey
        varbinary EncryptedContacts
        datetime2 UpdatedAt
        rowversion RowVersion
    }

    UserItemPreferences {
        uniqueidentifier UserId PK, FK
        uniqueidentifier ItemId PK, FK
        bit IsFavorite
    }

    UserPreferences {
        uniqueidentifier UserId PK, FK
        int AutoLockMinutes "1-240, default 15"
        int ClipboardClearSeconds "5-300, default 30"
        datetime2 UpdatedAt
    }

    VaultMembers {
        uniqueidentifier VaultId PK, FK
        uniqueidentifier UserId PK, FK
        tinyint Permission "1=View | 2=Edit | 3=Manage"
        tinyint Status "1=Invited | 2=PendingKey | 3=Active"
        uniqueidentifier InvitedByUserId
        int KeyVersion
        tinyint WrapType "1=AccountKey | 2=SealedBox"
        varbinary EncryptedVaultKey
        uniqueidentifier GrantedByUserId
        varbinary GrantSignature
        datetime2 ExpiresAt
        datetime2 CreatedAt
        rowversion RowVersion
    }

    Families {
        uniqueidentifier Id PK
        nvarchar Name
        uniqueidentifier CreatedByUserId
        datetime2 CreatedAt
        rowversion RowVersion
    }

    FamilyInvitations {
        uniqueidentifier Id PK
        uniqueidentifier FamilyId FK
        nvarchar Email
        nvarchar NormalizedEmail
        tinyint Role "2=Admin | 3=Member"
        binary TokenHash "SHA-256 only"
        uniqueidentifier InvitedByUserId
        datetime2 CreatedAt
        datetime2 ExpiresAt
        datetime2 AcceptedAt
        uniqueidentifier AcceptedUserId
        datetime2 DeclinedAt
        datetime2 RevokedAt
        nvarchar PlannedVaults "JSON"
    }

    FamilyMembers {
        uniqueidentifier FamilyId PK, FK
        uniqueidentifier UserId PK, FK
        tinyint Role "1=Owner | 2=Admin | 3=Member"
        tinyint Status "1=Invited | 2=Accepted"
        uniqueidentifier InvitedByUserId
        datetime2 InvitedAt
        datetime2 JoinedAt
    }

    Vaults {
        uniqueidentifier Id PK
        tinyint Type "1=Personal | 2=Shared | 3=Family"
        uniqueidentifier OwnerUserId FK
        uniqueidentifier OwnerFamilyId FK
        varbinary EncryptedMetadata
        varbinary EncryptedRoster
        int RosterVersion
        int CurrentKeyVersion
        bit RotationPending
        datetime2 CreatedAt
        rowversion RowVersion
    }

    AspNetUsers ||--o{ RefreshTokens : "has sessions"
    AspNetUsers ||--|| UserKeys : "has keys"
    AspNetUsers ||--|| UserPreferences : "has preferences"
    AspNetUsers ||--o{ UserItemPreferences : "has item settings"
    AspNetUsers ||--o{ Vaults : "owns"
    AspNetUsers ||--o{ VaultMembers : "is member"
    Vaults ||--o{ Items : "contains"
    Vaults ||--o{ Folders : "has folders"
    Folders ||--o{ Folders : "contains"
    Folders ||--o{ Items : "holds"
    Items ||--o{ ItemRevisions : "has history"
    Items ||--o{ UserItemPreferences : "has user settings"
    Vaults ||--o{ VaultMembers : "has members"
    Families ||--o{ FamilyMembers : "has members"
    Families ||--o{ FamilyInvitations : "has invitations"
    AspNetUsers ||--o{ FamilyMembers : "belongs to"
    Families ||--o{ Vaults : "owns"
```

## Tables

### AspNetUsers

ASP.NET Identity users (`ApplicationUser`). Other Identity tables (roles, claims, logins, tokens) are managed by Identity and not listed.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **Id** | `uniqueidentifier` | No | Primary key |
| UserName | `nvarchar(256)` | Yes | |
| NormalizedUserName | `nvarchar(256)` | Yes | Unique |
| Email | `nvarchar(256)` | Yes | |
| NormalizedEmail | `nvarchar(256)` | Yes | |
| EmailConfirmed | `bit` | No | |
| PasswordHash | `nvarchar(max)` | Yes | Login password hash |
| SecurityStamp | `nvarchar(max)` | Yes | |
| ConcurrencyStamp | `nvarchar(max)` | Yes | |
| LockoutEnd | `datetimeoffset` | Yes | |
| LockoutEnabled | `bit` | No | |
| AccessFailedCount | `int` | No | |
| FirstName | `nvarchar(max)` | Yes | |
| LastName | `nvarchar(max)` | Yes | |
| DisplayName | `nvarchar(100)` | Yes | Name shown to family and vault members (P2) |
| CreatedAt | `datetime2` | Yes | Registration time (null for accounts from before it was recorded) |
| PendingEmail | `nvarchar(256)` | Yes | Email change waiting for the link sent to it (7.11) |
| PendingEmailRequestedAt | `datetime2` | Yes | |

### AuditLogs

Security-relevant events (SECURITY-GUIDE.md 6.2). Deleted after `AuditConfig.RetentionMonths` (default 12). IP address, user agent and device name are removed after `AuditConfig.RequestInfoRetentionDays` (default 90). Indexes on `(ActorUserId, Timestamp)`, `(TargetType, TargetId, Timestamp)`, `(VaultId, Timestamp)` and `(DestinationVaultId, Timestamp)`.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **Id** | `uniqueidentifier` | No | Primary key |
| ActorUserId | `uniqueidentifier` | Yes | User who acted. No FK, so entries survive account deletion (7.15) |
| Action | `int` | No | `AuditAction` enum — `NotSet (0)`, `UserRegistered (1)`, `SignedIn (2)`, `SignInFailed (3)`, `AccountLockedOut (4)`, `SignedOut (5)`, `RefreshTokenReuseDetected (6)`, `NewDeviceLogin (7)`, `AuthKeyFailed (8)`, `LoginPasswordChanged (9)`, `LoginPasswordReset (10)`, `EmailConfirmed (11)`, `StepUp (12)`, `StepUpFailed (13)`, `SessionRevoked (14)`, `ItemCreated (15)`, `ItemUpdated (16)`, `ItemTrashed (17)`, `ItemRestored (18)`, `ItemPurged (19)`, `FolderCreated (20)`, `FolderUpdated (21)`, `FolderDeleted (22)`, `UserLookup (23)`, `FingerprintMismatch (24)`, `VaultCreated (25)`, `VaultUpdated (26)`, `VaultDeleted (27)`, `VaultMemberInvited (28)`, `VaultInvitationAccepted (29)`, `VaultInvitationDeclined (30)`, `VaultInvitationCancelled (31)`, `VaultMemberConfirmed (32)`, `VaultMemberUpdated (33)`, `VaultMemberExpired (34)`, `VaultMemberRemoved (35)`, `VaultLeft (36)`, `VaultKeyRotated (37)`, `ItemMoved (38)`, `FamilyCreated (39)`, `FamilyInvitationSent (40)`, `FamilyInvitationRevoked (41)`, `FamilyInvitationAccepted (42)`, `FamilyInvitationDeclined (43)`, `FamilyMemberRoleChanged (44)`, `FamilyMemberRemoved (45)`, `FamilyOwnershipTransferred (46)`, `FamilyRenamed (47)`, `FamilyLeft (48)`, `FamilyDeleted (49)`, `EmailChangeRequested (50)`, `EmailChanged (51)`, `AccountUpdated (52)`, `MasterPasswordChanged (53)`, `KdfUpgraded (54)`, `AccountKeysRotated (55)`, `ItemsExported (56)`, `AccountDeleted (57)`, `VaultRosterUpdated (58)`, `VaultOwnershipTransferred (59)`, `AccountDeletedByAdministrator (60)`, `VaultInvitationExpired (61)` |
| TargetType | `int` | No | `AuditTargetType` enum — `NotSet (0)`, `User (1)`, `Session (2)`, `Item (3)`, `Folder (4)`, `Vault (5)`, `Family (6)` |
| TargetId | `uniqueidentifier` | Yes | |
| VaultId | `uniqueidentifier` | Yes | The vault of the vault, item or folder; for a moved item the vault it left. No FK |
| DestinationVaultId | `uniqueidentifier` | Yes | Only for a moved item: the vault it went to. No FK |
| Timestamp | `datetime2` | No | UTC |
| IpAddress | `nvarchar(45)` | Yes | Personal data, removed after 90 days |
| UserAgent | `nvarchar(512)` | Yes | Personal data, removed after 90 days |
| Details | `nvarchar(4000)` | Yes | Typed JSON (`IAuditDetails`); never secrets, keys, tokens or ciphertext. A device name is removed after 90 days |

### EmailCounters

How many emails each user's actions sent in the current hour, and how many the server sent today (SECURITY-GUIDE.md 8.1). Ended rows are deleted daily. Index on `EndsAt`.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **Name** | `nvarchar(100)` | No | Composite PK. `Invitation`, `EmailChange`, the command name for other actions, or `DailyTotal` |
| **UserId** | `uniqueidentifier` | No | Composite PK. No FK; all zeros for `DailyTotal` |
| EndsAt | `datetime2` | No | UTC. An hour after the first email; midnight for `DailyTotal` |
| Count | `int` | No | |

### Families

Families (SECURITY-GUIDE.md 3.4, 6.2): administrative groups with roles. A family has no key and belonging to it never opens a vault.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **Id** | `uniqueidentifier` | No | Primary key |
| Name | `nvarchar(100)` | No | Plaintext (6.1) |
| CreatedByUserId | `uniqueidentifier` | No | |
| CreatedAt | `datetime2` | No | |
| RowVersion | `rowversion` | No | Optimistic concurrency |

### FamilyInvitations

Invitations by email to join a family, also for addresses without an account (SECURITY-GUIDE.md 6.2, 7.6). Accepting needs a confirmed email equal to the invited one. Unique index on `TokenHash`; indexes on `NormalizedEmail`, `(FamilyId, CreatedAt)` and `(InvitedByUserId, AcceptedAt)`.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **Id** | `uniqueidentifier` | No | Primary key |
| FamilyId | `uniqueidentifier` | No | FK → `Families.Id` (cascade delete) |
| Email | `nvarchar(256)` | No | As typed by the inviter |
| NormalizedEmail | `nvarchar(256)` | No | Compared with the accepting account's confirmed email |
| Role | `tinyint` | No | `FamilyRole` — `Admin (2)` or `Member (3)` |
| TokenHash | `binary(32)` | No | SHA-256 of the random token in the emailed link. The token itself is never stored |
| InvitedByUserId | `uniqueidentifier` | No | |
| CreatedAt | `datetime2` | No | |
| ExpiresAt | `datetime2` | No | 7 days after `CreatedAt` |
| AcceptedAt | `datetime2` | Yes | |
| AcceptedUserId | `uniqueidentifier` | Yes | The account that joined |
| DeclinedAt | `datetime2` | Yes | |
| RevokedAt | `datetime2` | Yes | Revoked, or replaced by a newer invitation to the same address |
| PlannedVaults | `nvarchar(max)` | Yes | JSON `[{VaultId, Permission}]`: family vaults the inviter's device adds the new member to, once the inviter confirms |

### FamilyMembers

A person's place in a family (SECURITY-GUIDE.md 6.2). Composite primary key `(FamilyId, UserId)`; index on `UserId`. Filtered unique index `IX_FamilyMembers_FamilyId_Owner` (`[Role] = 1`): exactly one owner per family.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **FamilyId** | `uniqueidentifier` | No | Primary key (composite); FK → `Families.Id` (cascade delete) |
| **UserId** | `uniqueidentifier` | No | Primary key (composite); FK → `AspNetUsers.Id` (restrict) |
| Role | `tinyint` | No | `FamilyRole` enum — `Owner (1)`, `Admin (2)`, `Member (3)` |
| Status | `tinyint` | No | `FamilyMemberStatus` enum — `Invited (1)`, `Accepted (2)` |
| InvitedByUserId | `uniqueidentifier` | No | |
| InvitedAt | `datetime2` | No | |
| JoinedAt | `datetime2` | Yes | Set when accepted |

### Folders

Folders that tidy a vault's items (SECURITY-GUIDE.md 6.2). Everyone in the vault sees every folder; folders never change who can see an item. Deleting a folder moves its items and sub-folders to its parent. Indexes on `VaultId` and `ParentFolderId`.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **Id** | `uniqueidentifier` | No | Primary key. Client-generated (part of the AAD); an existing ID is rejected with 409 |
| VaultId | `uniqueidentifier` | No | FK → `Vaults.Id` (cascade delete) |
| ParentFolderId | `uniqueidentifier` | Yes | FK → `Folders.Id` (no action); a folder of the same vault, null = top level; cycles are rejected |
| EncryptedName | `varbinary(max)` | No | Padded JSON `{ name }` under VK, AAD `fam/v1/folder/{vaultId}/{folderId}/{keyVersion}`; max 1 KiB + overhead |
| KeyVersion | `int` | No | VK version that encrypted the name; equals `Vaults.CurrentKeyVersion` on write |
| RowVersion | `rowversion` | No | Optimistic concurrency (rename/move; a move also checks the new parent's path to the root) |

### ItemRevisions

Previous payloads of an item (SECURITY-GUIDE.md 6.2), still under the item key with the AAD of their own revision. The last `ItemsConfig.MaxRevisions` (default 10) are kept. Composite primary key `(ItemId, Revision)`.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **ItemId** | `uniqueidentifier` | No | Primary key (composite); FK → `Items.Id` (cascade delete) |
| **Revision** | `int` | No | Primary key (composite); the revision number of this payload |
| EncryptedPayload | `varbinary(max)` | No | Under IK, AAD `fam/v1/item/{itemId}/{revision}` |
| CreatedByUserId | `uniqueidentifier` | No | Author of this revision. No FK |
| CreatedAt | `datetime2` | No | |

### Items

Vault items as opaque ciphertext (SECURITY-GUIDE.md 5.4, 6.2). Index on `(VaultId, DeletedAt)`.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **Id** | `uniqueidentifier` | No | Primary key. Client-generated (part of the AADs); an existing ID is rejected with 409 |
| VaultId | `uniqueidentifier` | No | FK → `Vaults.Id` (cascade delete) |
| FolderId | `uniqueidentifier` | Yes | FK → `Folders.Id` (no action); a folder of the same vault, null = top level |
| EncryptedItemKey | `varbinary(73)` | No | IK under VK |
| ItemKeyVaultKeyVersion | `int` | No | VK version that wraps the IK; equals `Vaults.CurrentKeyVersion` on write |
| EncryptedPayload | `varbinary(max)` | No | Under IK; max 64 KiB |
| Revision | `int` | No | Starts at 1, +1 per edit; part of the payload's AAD |
| CreatedByUserId | `uniqueidentifier` | No | No FK: the item outlives the member |
| UpdatedByUserId | `uniqueidentifier` | No | No FK |
| CreatedAt | `datetime2` | No | |
| UpdatedAt | `datetime2` | No | |
| DeletedAt | `datetime2` | Yes | Set while the item is in the trash; the daily job deletes the item `ItemsConfig:TrashRetentionDays` (30) days later |
| DeletedByUserId | `uniqueidentifier` | Yes | Who moved the item to the trash; no FK, like `CreatedByUserId`; cleared on restore; null for items trashed before it was recorded |
| RowVersion | `rowversion` | No | Optimistic concurrency between members editing at once |

### RefreshTokens

Opaque refresh tokens (SECURITY-GUIDE.md 6.2). Only the hash is stored; rotated on every use with reuse detection. Purged 30 days after expiry or revocation.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **Id** | `uniqueidentifier` | No | Primary key |
| UserId | `uniqueidentifier` | No | FK → `AspNetUsers.Id` (cascade delete) |
| TokenHash | `binary(32)` | No | SHA-256 of the 32 random token bytes. Unique |
| SessionId | `uniqueidentifier` | No | Rotation chain (one sign-in); `sid` claim of access tokens. Indexed |
| DeviceName | `nvarchar(100)` | Yes | |
| UserAgent | `nvarchar(512)` | Yes | Personal data |
| IpAddress | `nvarchar(45)` | Yes | Personal data |
| DeviceHash | `binary(32)` | Yes | SHA-256 of the device cookie and the user ID. A sign-in with a known one isn't announced. Null once the device is forgotten |
| SecurityStamp | `nvarchar(256)` | No | User's security stamp at issue; a change ends the session |
| SessionStartedAt | `datetime2` | No | When the session signed in; the same for its whole chain |
| CreatedAt | `datetime2` | No | |
| LastUsedAt | `datetime2` | No | |
| ExpiresAt | `datetime2` | No | Sliding, default 14 days, but at most 90 days after `SessionStartedAt`. Index `(UserId, ExpiresAt)` |
| RevokedAt | `datetime2` | Yes | Logout, reuse detection, password or email change, signed out by the user; concurrency token |
| ReplacedByTokenHash | `binary(32)` | Yes | Set on rotation; concurrency token |

### ReservedRegistrationIds

The user ID and vault ID of each registration attempt, reserved for its email whether or not an account was created (SECURITY-GUIDE.md 7.1). Ended rows are deleted daily. Index on `ExpiresAt`.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **Id** | `uniqueidentifier` | No | Primary key. User ID or vault ID. No FK: there may be no account |
| EmailHash | `binary(32)` | No | HMAC-SHA256 over the ID and the email, with a key derived from the server key (5.7) |
| ExpiresAt | `datetime2` | No | UTC. 5 days after the last attempt |

### UserKeys

A user's key material (SECURITY-GUIDE.md 4, 6.2), 1:1 with `AspNetUsers` in its own table so Identity operations can't overwrite it. Every secret is client-side ciphertext (5.2 format).

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **UserId** | `uniqueidentifier` | No | Primary key; FK → `AspNetUsers.Id` (cascade delete) |
| KdfAlgorithm | `tinyint` | No | `KdfAlgorithm` enum — `Argon2id (1)`, parallelism 1 |
| KdfSalt | `varbinary(16)` | No | Regenerated on every new wrap |
| KdfMemoryKiB | `int` | No | 19 MiB – 512 MiB, whole MiB (5.1) |
| KdfIterations | `int` | No | 2 – 10 (5.1) |
| EncryptedAccountKey | `varbinary(102)` | No | AK under MK, then under the server key (5.7). The only copy (no recovery) |
| AccountKeyAuthHash | `binary(32)` | No | SHA-256 of AuthK (7.16) |
| AccountKeyVersion | `int` | No | Increments on full account key rotation |
| AccountKeyCreatedAt | `datetime2` | No | When the current account key was created: registration or the last full rotation |
| MasterPasswordVersion | `int` | No | Increments on every master password change |
| PublicEncryptionKey | `varbinary(32)` | No | X25519 |
| PublicSigningKey | `varbinary(32)` | No | Ed25519 |
| PublicKeySignature | `varbinary(64)` | No | Ed25519 self-signature over the `keys` string (5.5), verified by the API |
| EncryptedPrivateEncryptionKey | `varbinary(73)` | No | X25519 private key under AK |
| EncryptedPrivateSigningKey | `varbinary(73)` | No | Ed25519 seed under AK |
| EncryptedContacts | `varbinary(max)` | Yes | Pinned fingerprints and known vaults under AK, created at registration |
| UpdatedAt | `datetime2` | No | |
| RowVersion | `rowversion` | No | Optimistic concurrency |

### UserItemPreferences

A user's own settings for an item, today only the favorite flag. Only the user sees them, even in shared vaults. Composite primary key `(UserId, ItemId)`; index on `ItemId`. A row exists only while it holds a setting: removing a favorite deletes it.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **UserId** | `uniqueidentifier` | No | Primary key (composite); FK → `AspNetUsers.Id` (cascade delete) |
| **ItemId** | `uniqueidentifier` | No | Primary key (composite); FK → `Items.Id` (cascade delete: purged with the item) |
| IsFavorite | `bit` | No | The item is one of the user's favorites |

### UserPreferences

A user's lock and clipboard settings (SECURITY-GUIDE.md 7.3, 8.2), 1:1 with `AspNetUsers`. The row is created when the user first saves a setting; until then the defaults apply. Check constraints `CK_UserPreferences_AutoLockMinutes` and `CK_UserPreferences_ClipboardClearSeconds` enforce the ranges.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **UserId** | `uniqueidentifier` | No | Primary key; FK → `AspNetUsers.Id` (cascade delete) |
| AutoLockMinutes | `int` | No | Idle minutes before the client locks the vault. 1 – 240, default 15 |
| ClipboardClearSeconds | `int` | No | Seconds before the client clears a copied password. 5 – 300, default 30 |
| UpdatedAt | `datetime2` | No | |

### VaultMembers

Membership of a user in a vault and their copy of the vault key (SECURITY-GUIDE.md 6.2, 7.6). Composite primary key `(VaultId, UserId)`; index on `UserId`.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **VaultId** | `uniqueidentifier` | No | Primary key (composite); FK → `Vaults.Id` (cascade delete) |
| **UserId** | `uniqueidentifier` | No | Primary key (composite); FK → `AspNetUsers.Id` (restrict) |
| Permission | `tinyint` | No | `VaultPermission` enum — `View (1)`, `Edit (2)`, `Manage (3)` |
| Status | `tinyint` | No | `VaultMemberStatus` enum — `Invited (1)`, `PendingKey (2)`, `Active (3)` |
| InvitedByUserId | `uniqueidentifier` | No | |
| KeyVersion | `int` | No | Equals `Vaults.CurrentKeyVersion` for active members |
| WrapType | `tinyint` | No | `WrapType` enum — `AccountKey (1)`, `SealedBox (2)` |
| EncryptedVaultKey | `varbinary(100)` | Yes | 73 bytes (`AccountKey`) or 100 (`SealedBox`). Null until active |
| GrantedByUserId | `uniqueidentifier` | Yes | Signer of a `SealedBox` grant |
| GrantSignature | `varbinary(64)` | Yes | Ed25519 over the `grant` string (5.5) |
| ExpiresAt | `datetime2` | Yes | Access expiry |
| CreatedAt | `datetime2` | No | |
| RowVersion | `rowversion` | No | Optimistic concurrency |

### Vaults

Vaults (SECURITY-GUIDE.md 3.2, 6.2). Name, icon, colour and member roster are encrypted under the vault key. Check constraint `CK_Vaults_ExactlyOneOwner`: Personal/Shared vaults have only `OwnerUserId`, Family vaults only `OwnerFamilyId`. Filtered unique index `IX_Vaults_OwnerUserId_Personal` (`[Type] = 1`): one personal vault per user.

| Column | Type | Nullable | Notes |
|---|---|---|---|
| **Id** | `uniqueidentifier` | No | Primary key. Client-generated (part of every AAD) |
| Type | `tinyint` | No | `VaultType` enum — `Personal (1)`, `Shared (2)`, `Family (3)` |
| OwnerUserId | `uniqueidentifier` | Yes | FK → `AspNetUsers.Id` (restrict). Personal and shared vaults |
| OwnerFamilyId | `uniqueidentifier` | Yes | FK → `Families.Id` (restrict). Family vaults. Indexed |
| EncryptedMetadata | `varbinary(max)` | No | Name, icon, colour, type and owner under VK (5.6); max 4 KiB |
| EncryptedRoster | `varbinary(max)` | No | Authoritative member list under VK (5.6); max 64 KiB |
| RosterVersion | `int` | No | Increments by exactly 1 per roster change |
| CurrentKeyVersion | `int` | No | |
| RotationPending | `bit` | No | Set when a member leaves or is removed |
| CreatedAt | `datetime2` | No | |
| RowVersion | `rowversion` | No | Optimistic concurrency |

## Relationships

| From | To | Type | FK Column |
|---|---|---|---|
| `FamilyInvitations` | `Families` | Many → One | `FamilyId` |
| `FamilyMembers` | `AspNetUsers` | Many → One | `UserId` |
| `FamilyMembers` | `Families` | Many → One | `FamilyId` |
| `Folders` | `Folders` | Many → One | `ParentFolderId` |
| `Folders` | `Vaults` | Many → One | `VaultId` |
| `ItemRevisions` | `Items` | Many → One | `ItemId` |
| `Items` | `Folders` | Many → One | `FolderId` |
| `Items` | `Vaults` | Many → One | `VaultId` |
| `RefreshTokens` | `AspNetUsers` | Many → One | `UserId` |
| `UserItemPreferences` | `AspNetUsers` | Many → One | `UserId` |
| `UserItemPreferences` | `Items` | Many → One | `ItemId` |
| `UserKeys` | `AspNetUsers` | One → One | `UserId` |
| `UserPreferences` | `AspNetUsers` | One → One | `UserId` |
| `VaultMembers` | `AspNetUsers` | Many → One | `UserId` |
| `VaultMembers` | `Vaults` | Many → One | `VaultId` |
| `Vaults` | `AspNetUsers` | Many → One | `OwnerUserId` |
| `Vaults` | `Families` | Many → One | `OwnerFamilyId` |

---

> **Tip:** For a local interactive diagram open [`DataModel.dbml`](DataModel.dbml) with the
> *DBML Entity Relationship Diagram* VS Code extension.
