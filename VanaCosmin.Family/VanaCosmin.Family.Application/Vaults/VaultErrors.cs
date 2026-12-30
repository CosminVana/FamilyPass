using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Vaults;

public static class VaultErrors
{
    public const int MaxEncryptedMetadataLength = 4 * 1024;

    public const int MaxEncryptedRosterLength = CryptoBlob.DefaultMaxPayloadLength;

    public const int InitialVersion = 1;

    public const int MaxRotationRequestBytes = 20 * 1024 * 1024;

    public const int RowVersionLength = 8;

    public const int InvitationLifetimeDays = 7;

    public const string ConflictKey = "Conflict";

    public const string IdTaken = "A vault with this ID already exists.";
    public const string Conflict = "Someone else changed this vault. Reload it and try again.";
    public const string KeyVersion = "The vault key changed. Reload the vault and try again.";
    public const string OnlyShared = "Only shared and family vaults can be created here: the personal vault is created at registration.";
    public const string FamilyId = "A family vault needs its family, and only a family vault has one.";
    public const string RosterVersion = "A new vault's roster version must be 1.";
    public const string OwnVaultKey = "The vault key must be a 73-byte wrapped key.";
    public const string RowVersionRequired = "The row version is required.";
    public const string RosterChanged = "The vault's people changed meanwhile. Reload the vault and try again.";
    public const string PersonalNotShared = "A personal vault can't be shared.";
    public const string NotFamilyMember = "Only members of the family can be added to a family vault.";
    public const string FamilyVaultManager = "A family vault always needs a manager. Make someone else a manager first.";
    public const string NoSuchUser = "There is no account with this ID.";
    public const string AlreadyMember = "This person is already in the vault or invited to it.";
    public const string ExpiresInPast = "The access end must be in the future.";
    public const string NotInvited = "There is no invitation to this vault waiting for an answer.";
    public const string NotPendingKey = "This person isn't waiting for the vault key.";
    public const string NotInvitedMember = "This person isn't invited to the vault.";
    public const string SealedVaultKey = "The vault key must be a 100-byte sealed box.";
    public const string GrantSignature = "The grant signature doesn't verify with your signing key.";
    public const string NotActive = "Your membership of this vault isn't active.";
    public const string PermissionInvalid = "The permission must be View, Edit or Manage.";
    public const string UseLeave = "To leave a vault yourself, use leave instead of remove.";
    public const string OwnerCannotLeave = "You can't leave your personal vault.";
    public const string RotationVersion = "The vault key changed meanwhile. Reload the vault and try again.";
    public const string RotationMembers = "The new key must be given to exactly the vault's current members.";
    public const string RotationItems = "Every item of the vault, including the trash, and each of its versions must be re-encrypted exactly once.";
    public const string RotationFolders = "Every folder of the vault must be re-encrypted exactly once.";
    public const string RotationWrap = "Your own copy must be a 73-byte wrapped key; other members' copies 100-byte sealed boxes with a grant signature.";
    public const string LastManager = "A vault with other people needs another manager first. Make someone else a manager, then try again.";
    public const string OwnerStays = "The owner of a vault can't be removed. They leave it themselves and choose who takes it over.";
    public const string OwnerAccess = "The owner of a vault always manages it, without an end date.";
    public const string OwnerHandsOver = "You own this vault. Hand it over to another manager when you leave, or delete it.";
    public const string NewOwner = "The new owner must be another manager of the vault, without an end date.";
    public const string NotOwner = "Only the owner of a shared vault can hand it over.";
    public const string OwnerOfPersonal = "The owner of a personal vault always manages it.";
    public static readonly string Metadata = $"The metadata must be an encrypted blob of at most {MaxEncryptedMetadataLength} bytes.";
    public static readonly string Roster = $"The roster must be an encrypted blob of at most {MaxEncryptedRosterLength} bytes.";
}