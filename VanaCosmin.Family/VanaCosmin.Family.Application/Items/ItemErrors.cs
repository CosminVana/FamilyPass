namespace VanaCosmin.Family.Application.Items;

public static class ItemErrors
{
    public const string ConflictKey = "Conflict";

    public const string IdTaken = "An item with this ID already exists.";
    public const string Conflict = "Someone else changed this item. Reload it and try again.";
    public const string KeyVersion = "The vault key changed. Reload the vault and try again.";
    public const string Revision = "The revision must be the item's current revision plus one.";
    public const string InTrash = "Restore the item before editing it.";
    public const string NotInTrash = "Move the item to the trash before deleting it for good.";
    public const string EmptyTrashOnly = "Only the trash can be emptied: add deleted=true.";
    public const string NoFolder = "The folder doesn't exist in this vault.";
    public const string SameVault = "The item is already in this vault.";
    public const string MoveFromTrash = "Restore the item before moving it.";
}