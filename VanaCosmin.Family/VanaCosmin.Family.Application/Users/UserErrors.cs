namespace VanaCosmin.Family.Application.Users;

public static class UserErrors
{
    public const string ConflictKey = "Conflict";

    public const string DeleteSelf = "Delete your own account in Settings.";
    public const string NewFamilyOwners = "Choose one new owner for each family.";
    public const string DeletionChanged = "This person's vaults or families need attention first, or changed meanwhile. Load the account again.";
}