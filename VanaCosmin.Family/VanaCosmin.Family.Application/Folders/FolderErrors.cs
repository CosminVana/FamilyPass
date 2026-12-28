using VanaCosmin.Family.Common.Crypto;

namespace VanaCosmin.Family.Application.Folders;

public static class FolderErrors
{
    public const int MaxEncryptedNameLength = 1024 + CryptoBlob.MinLength;

    public const string ConflictKey = "Conflict";

    public const string IdTaken = "A folder with this ID already exists.";
    public const string Conflict = "Someone else changed the folders of this vault. Reload them and try again.";
    public const string KeyVersion = "The vault key changed. Reload the vault and try again.";
    public const string NoParent = "The parent folder doesn't exist in this vault.";
    public const string Cycle = "A folder can't be moved into itself or into one of its own sub-folders.";
    public static readonly string Name = $"The name must be an encrypted blob of at most {MaxEncryptedNameLength} bytes.";
}