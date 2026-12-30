namespace VanaCosmin.Family.Domain.Entities;

public enum AuditAction
{
    NotSet = 0,
    UserRegistered = 1,
    SignedIn = 2,
    SignInFailed = 3,
    AccountLockedOut = 4,
    SignedOut = 5,
    RefreshTokenReuseDetected = 6,
    NewDeviceLogin = 7,
    AuthKeyFailed = 8,
    LoginPasswordChanged = 9,
    LoginPasswordReset = 10,
    EmailConfirmed = 11,
    StepUp = 12,
    StepUpFailed = 13,
    SessionRevoked = 14,
    ItemCreated = 15,
    ItemUpdated = 16,
    ItemTrashed = 17,
    ItemRestored = 18,
    ItemPurged = 19,
    FolderCreated = 20,
    FolderUpdated = 21,
    FolderDeleted = 22,
    UserLookup = 23,
    FingerprintMismatch = 24,
    VaultCreated = 25,
    VaultUpdated = 26,
    VaultDeleted = 27,
    VaultMemberInvited = 28,
    VaultInvitationAccepted = 29,
    VaultInvitationDeclined = 30,
    VaultInvitationCancelled = 31,
    VaultMemberConfirmed = 32,
    VaultMemberUpdated = 33,
    VaultMemberExpired = 34,
    VaultMemberRemoved = 35,
    VaultLeft = 36,
    VaultKeyRotated = 37,
    ItemMoved = 38,
    FamilyCreated = 39,
    FamilyInvitationSent = 40,
    FamilyInvitationRevoked = 41,
    FamilyInvitationAccepted = 42,
    FamilyInvitationDeclined = 43,
    FamilyMemberRoleChanged = 44,
    FamilyMemberRemoved = 45,
    FamilyOwnershipTransferred = 46,
    FamilyRenamed = 47,
    FamilyLeft = 48,
    FamilyDeleted = 49,
    EmailChangeRequested = 50,
    EmailChanged = 51,
    AccountUpdated = 52,
    MasterPasswordChanged = 53,
    KdfUpgraded = 54,
    AccountKeysRotated = 55,
    ItemsExported = 56,
    AccountDeleted = 57,
    VaultRosterUpdated = 58,
    VaultOwnershipTransferred = 59,
    AccountDeletedByAdministrator = 60,
    VaultInvitationExpired = 61,
}

public enum AuditTargetType
{
    NotSet = 0,
    User = 1,
    Session = 2,
    Item = 3,
    Folder = 4,
    Vault = 5,
    Family = 6,
}

public enum KdfAlgorithm : byte
{
    Argon2id = 1,
}

public enum VaultType : byte
{
    Personal = 1,
    Shared = 2,
    Family = 3,
}

public enum VaultPermission : byte
{
    View = 1,
    Edit = 2,
    Manage = 3,
}

public enum VaultMemberStatus : byte
{
    Invited = 1,

    PendingKey = 2,

    Active = 3,
}

public enum WrapType : byte
{
    AccountKey = 1,

    SealedBox = 2,
}

public enum FamilyRole : byte
{
    Owner = 1,
    Admin = 2,
    Member = 3,
}

public enum FamilyMemberStatus : byte
{
    Invited = 1,

    Accepted = 2,
}