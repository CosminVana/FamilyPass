namespace VanaCosmin.Family.Application.Account;

public static class AccountErrors
{
    public const string ConflictKey = "Conflict";

    public const string ContactsConflict = "Your contacts changed on another device. Reload them and try again.";

    public const string MasterPasswordConflict = "Your master password was changed on another device. Lock and unlock with the new one, then try again.";
    public const string WeakerKdf = "The new key derivation settings must be stronger than the current ones.";
    public const string InvalidKdfMemory = "Memory must be a whole number of MiB between 19 MiB and 512 MiB.";
    public const string InvalidKdfIterations = "Iterations must be between 2 and 10.";
    public const string DeletionBlocked = "Delete or leave every vault and hand over the families you own before deleting the account.";
    public const string WrappedKey = "Must be a wrapped key in the 0x01 format (73 bytes).";

    public const string KeysChanged = "Your keys were changed on another device. Lock, unlock and try again.";
    public const string RotationVaults = "Every vault you hold a key for must be in the rotation exactly once: rotated if you manage it, re-wrapped otherwise.";
    public const string RotationOwnKey = "Your copy of a vault key doesn't match the vault's current key version.";
    public const string RotationSignature = "The new public keys aren't signed by the new signing key.";
    public const string RotationContacts = "Your pinned contacts must be re-encrypted with the new account key.";

    public const int MaxKeyRotationRequestBytes = 64 * 1024 * 1024;

    public const int MaxNameLength = 100;
    public const string Name = "Use at most 100 characters for your name.";
    public const string NewEmail = "Enter a valid email address of at most 256 characters.";
    public const string SameEmail = "This is already your email address.";
    public const string EmailTaken = "Another account uses this email address.";

    public const string EmailChangeLink = "This link is not valid or has expired. Ask for the email change again.";

    public const string EmailChangePath = "/settings/account/confirm-email";
}