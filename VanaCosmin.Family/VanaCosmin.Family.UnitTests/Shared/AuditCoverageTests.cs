using Cortex.Mediator.Commands;
using System.Text.RegularExpressions;
using VanaCosmin.Family.Application.Mediator.CQRS;

namespace VanaCosmin.Family.UnitTests.Shared;

[TestClass]
public sealed partial class AuditCoverageTests
{
    private static readonly Dictionary<string, string[]> Expected = new()
    {
        ["ConfirmEmailChangeCommand"] = ["EmailChanged"],
        ["ReportActivityCommand"] = ["FingerprintMismatch", "ItemsExported"],
        ["RequestEmailChangeCommand"] = ["EmailChangeRequested"],
        ["RevokeOtherSessionsCommand"] = ["SessionRevoked"],
        ["RevokeSessionCommand"] = ["SessionRevoked"],
        ["UpdateAccountCommand"] = ["AccountUpdated"],
        ["ChangeMasterPasswordCommand"] = ["MasterPasswordChanged"],
        ["UpgradeKdfCommand"] = ["KdfUpgraded"],
        ["RotateAccountKeysCommand"] = ["AccountKeysRotated", "VaultKeyRotated"],
        ["DeleteAccountCommand"] = ["AccountDeleted", "FamilyLeft"],
        ["UpdateContactsCommand"] = [],
        ["UpdatePreferencesCommand"] = [],
        ["CheckAuthKeyCommand"] = [],
        ["ChangePasswordCommand"] = ["LoginPasswordChanged"],
        ["ConfirmEmailCommand"] = ["AccountLockedOut", "EmailConfirmed", "SignInFailed"],
        ["ForgotPasswordCommand"] = [],
        ["RefreshSessionCommand"] = ["RefreshTokenReuseDetected"],
        ["ResendEmailConfirmationCommand"] = [],
        ["ResetPasswordCommand"] = ["LoginPasswordReset"],
        ["StepUpCommand"] = ["AccountLockedOut", "StepUp", "StepUpFailed"],
        ["UserLoginCommand"] = ["AccountLockedOut", "NewDeviceLogin", "SignInFailed", "SignedIn"],
        ["UserLogoutCommand"] = ["SignedOut"],
        ["UserRegistrationCommand"] = ["UserRegistered"],
        ["AnswerFamilyInvitationCommand"] = ["FamilyInvitationAccepted", "FamilyInvitationDeclined"],
        ["CreateFamilyCommand"] = ["FamilyCreated"],
        ["CreateFamilyInvitationCommand"] = ["FamilyInvitationSent"],
        ["DeleteFamilyCommand"] = ["FamilyDeleted"],
        ["LeaveFamilyCommand"] = ["FamilyLeft", "VaultLeft"],
        ["RemoveFamilyMemberCommand"] = ["FamilyMemberRemoved", "VaultMemberRemoved"],
        ["RevokeFamilyInvitationCommand"] = ["FamilyInvitationRevoked"],
        ["TransferFamilyOwnershipCommand"] = ["FamilyOwnershipTransferred"],
        ["UpdateFamilyCommand"] = ["FamilyRenamed"],
        ["UpdateFamilyMemberCommand"] = ["FamilyMemberRoleChanged"],
        ["CreateFolderCommand"] = ["FolderCreated"],
        ["DeleteFolderCommand"] = ["FolderDeleted"],
        ["UpdateFolderCommand"] = ["FolderUpdated"],
        ["CreateItemCommand"] = ["ItemCreated"],
        ["MoveItemCommand"] = ["ItemMoved"],
        ["PurgeItemCommand"] = ["ItemPurged"],
        ["EmptyTrashCommand"] = ["ItemPurged"],
        ["RestoreItemCommand"] = ["ItemRestored"],
        ["SetItemFavoriteCommand"] = [],
        ["TrashItemCommand"] = ["ItemTrashed"],
        ["UpdateItemCommand"] = ["ItemUpdated"],
        ["AcceptVaultInvitationCommand"] = ["VaultInvitationAccepted"],
        ["ConfirmVaultMemberCommand"] = ["VaultMemberConfirmed"],
        ["CreateVaultCommand"] = ["VaultCreated"],
        ["DeleteVaultCommand"] = ["VaultDeleted"],
        ["InviteVaultMemberCommand"] = ["VaultMemberInvited"],
        ["LeaveVaultCommand"] = ["VaultInvitationDeclined", "VaultLeft", "VaultOwnershipTransferred"],
        ["RemoveVaultMemberCommand"] = ["VaultInvitationCancelled", "VaultMemberRemoved"],
        ["RotateVaultCommand"] = ["VaultKeyRotated"],
        ["UpdateOwnVaultKeyCommand"] = [],
        ["UpdateVaultMemberCommand"] = ["VaultMemberUpdated"],
        ["UpdateVaultRosterCommand"] = ["VaultRosterUpdated"],
        ["UpdateVaultMetadataCommand"] = ["VaultUpdated"],
        ["DeleteUserCommand"] =
        [
            "AccountDeletedByAdministrator", "FamilyDeleted", "FamilyMemberRemoved", "FamilyOwnershipTransferred",
            "VaultDeleted", "VaultInvitationCancelled", "VaultMemberRemoved",
        ],
    };

    [GeneratedRegex(@"AuditAction\.([A-Za-z]+)")]
    private static partial Regex AuditActionReference();

    private static IEnumerable<string> CommandNames() =>
        typeof(BaseCommand<>).Assembly.GetTypes()
            .Where(t => t is { IsAbstract: false, IsClass: true, IsGenericTypeDefinition: false }
                && t.GetInterfaces().Any(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(ICommand<>)))
            .Select(t => t.Name);

    private static DirectoryInfo ApplicationSource()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = new DirectoryInfo(Path.Combine(dir.FullName, "VanaCosmin.Family.Application"));
            if (candidate.Exists && candidate.GetFiles("*.csproj").Length > 0)
                return candidate;
        }
        throw new InvalidOperationException("The Application source folder wasn't found.");
    }

    [TestMethod]
    public void Every_command_is_listed()
    {
        var missing = CommandNames().Except(Expected.Keys).Order().ToList();
        var stale = Expected.Keys.Except(CommandNames()).Order().ToList();

        Assert.IsEmpty(missing, $"List the audit actions of: {string.Join(", ", missing)}");
        Assert.IsEmpty(stale, $"No such command: {string.Join(", ", stale)}");
    }

    [TestMethod]
    public void Every_command_writes_exactly_its_audit_actions()
    {
        var source = ApplicationSource();
        List<string> problems = [];
        foreach (var (command, expected) in Expected)
        {
            var handler = source.EnumerateFiles($"{command}Handler.cs", SearchOption.AllDirectories)
                .SingleOrDefault(f => !f.FullName.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}"));
            if (handler is null)
            {
                problems.Add($"{command}: handler file not found");
                continue;
            }

            var actual = handler.Directory!.EnumerateFiles("*.cs")
                .SelectMany(f => AuditActionReference().Matches(File.ReadAllText(f.FullName)).Select(m => m.Groups[1].Value))
                .ToHashSet();
            if (!actual.SetEquals(expected))
                problems.Add($"{command}: expected [{string.Join(", ", expected.Order())}], found [{string.Join(", ", actual.Order())}]");
        }

        Assert.IsEmpty(problems, string.Join(Environment.NewLine, problems));
    }
}