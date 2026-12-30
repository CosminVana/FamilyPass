using VanaCosmin.Family.Domain.Entities;

namespace VanaCosmin.Family.Application.Activity;

public enum ActivityCategory
{
    None,
    SignIns,
    Security,
    Sharing,
    Vaults,
    Items,
    People,
}

public static class ActivityCategories
{
    public static readonly IReadOnlyList<ActivityCategory> Account = [ActivityCategory.SignIns, ActivityCategory.Security, ActivityCategory.Sharing];

    public static readonly IReadOnlyList<ActivityCategory> Family = [ActivityCategory.People, ActivityCategory.Sharing, ActivityCategory.Vaults, ActivityCategory.Items];

    public static ActivityCategory Of(AuditAction action) => action switch
    {
        AuditAction.SignedIn or AuditAction.SignInFailed or AuditAction.AccountLockedOut or AuditAction.SignedOut
            or AuditAction.RefreshTokenReuseDetected or AuditAction.NewDeviceLogin or AuditAction.StepUp
            or AuditAction.StepUpFailed or AuditAction.SessionRevoked => ActivityCategory.SignIns,
        AuditAction.UserRegistered or AuditAction.AuthKeyFailed or AuditAction.LoginPasswordChanged
            or AuditAction.LoginPasswordReset or AuditAction.EmailConfirmed or AuditAction.FingerprintMismatch
            or AuditAction.EmailChangeRequested or AuditAction.EmailChanged or AuditAction.AccountUpdated
            or AuditAction.MasterPasswordChanged or AuditAction.KdfUpgraded or AuditAction.AccountKeysRotated
            or AuditAction.ItemsExported or AuditAction.AccountDeleted
            or AuditAction.AccountDeletedByAdministrator => ActivityCategory.Security,
        AuditAction.VaultMemberInvited or AuditAction.VaultInvitationAccepted or AuditAction.VaultInvitationDeclined
            or AuditAction.VaultInvitationCancelled or AuditAction.VaultInvitationExpired
            or AuditAction.VaultMemberConfirmed or AuditAction.VaultMemberUpdated
            or AuditAction.VaultMemberExpired or AuditAction.VaultMemberRemoved or AuditAction.VaultLeft
            or AuditAction.VaultOwnershipTransferred => ActivityCategory.Sharing,
        AuditAction.VaultCreated or AuditAction.VaultUpdated or AuditAction.VaultDeleted
            or AuditAction.VaultKeyRotated or AuditAction.VaultRosterUpdated => ActivityCategory.Vaults,
        AuditAction.ItemCreated or AuditAction.ItemUpdated or AuditAction.ItemTrashed or AuditAction.ItemRestored
            or AuditAction.ItemPurged or AuditAction.ItemMoved or AuditAction.FolderCreated or AuditAction.FolderUpdated
            or AuditAction.FolderDeleted => ActivityCategory.Items,
        AuditAction.FamilyCreated or AuditAction.FamilyInvitationSent or AuditAction.FamilyInvitationRevoked
            or AuditAction.FamilyInvitationAccepted or AuditAction.FamilyInvitationDeclined
            or AuditAction.FamilyMemberRoleChanged or AuditAction.FamilyMemberRemoved
            or AuditAction.FamilyOwnershipTransferred or AuditAction.FamilyRenamed or AuditAction.FamilyLeft
            or AuditAction.FamilyDeleted => ActivityCategory.People,
        AuditAction.NotSet or AuditAction.UserLookup => ActivityCategory.None,
        _ => throw new ArgumentOutOfRangeException(nameof(action), action, "Place the new audit action in an activity category."),
    };

    public static List<AuditAction>? Actions(IReadOnlyList<ActivityCategory> scope, string? type)
    {
        IReadOnlyList<ActivityCategory> wanted = scope;
        if (!string.IsNullOrWhiteSpace(type))
        {
            if (!Enum.TryParse<ActivityCategory>(type, ignoreCase: true, out var category) || !scope.Contains(category))
                return null;
            wanted = [category];
        }
        return [.. Enum.GetValues<AuditAction>().Where(a => wanted.Contains(Of(a)))];
    }

    public static bool IsFilter(IReadOnlyList<ActivityCategory> scope, string? type) => Actions(scope, type) is not null;
}