using System.Globalization;
using System.Net;
using System.Text;
using VanaCosmin.Family.Application.Families;
using VanaCosmin.Family.Application.Vaults;

namespace VanaCosmin.Family.Application.Shared.Email;

public static class EmailTemplates
{
    public const string ProductName = "Family Vault";

    private const string NotYou =
        "If this wasn't you, change your login password now and review your devices in Settings.";

    public static EmailMessage ConfirmEmail(string to, Uri link) => Build(to,
        "Confirm your email address",
        "Confirm your email address to finish creating your account. You'll need the login password you chose when you registered.",
        link: link, linkText: "Confirm email address",
        footer: "If you didn't create an account, ignore this email: the account is deleted after a few days.");

    public static EmailMessage AlreadyRegistered(string to) => Build(to,
        "Someone tried to create an account with your email",
        "Someone tried to create a new account with this email address, but you already have one. No new account was created and your account was not changed.",
        footer: "If this was you, sign in instead, or reset your login password from the sign-in page. If it wasn't you, you can ignore this email.");

    public static EmailMessage ResetLoginPassword(string to, Uri link) => Build(to,
        "Reset your login password",
        "Someone asked to reset the login password of your account. The link works for 1 hour. Your vaults are not affected: they still need your master password.",
        link: link, linkText: "Choose a new login password",
        footer: "If you didn't ask for this, ignore this email. Your password stays the same.");

    public static EmailMessage NewDeviceSignIn(string to, string deviceName, string? ipAddress, DateTime signedInAtUtc) => Build(to,
        "New sign-in to your account",
        $"Your account was signed in from a new device: {deviceName}" +
        (ipAddress is null ? "" : $" (IP address {ipAddress})") +
        $" on {Format(signedInAtUtc)}.",
        footer: NotYou);

    public static EmailMessage LoginPasswordChanged(string to, DateTime changedAtUtc) => Build(to,
        "Your login password was changed",
        $"The login password of your account was changed on {Format(changedAtUtc)}. Other devices were signed out.",
        footer: "If this wasn't you, reset your login password from the sign-in page.");

    public static EmailMessage MasterPasswordChanged(string to, DateTime changedAtUtc) => Build(to,
        "Your master password was changed",
        $"The master password of your account was changed on {Format(changedAtUtc)}.",
        footer: "If this wasn't you, someone knows your master password. Change it and rotate your account keys in Settings > Encryption keys.");

    public static EmailMessage AccountEmailChangedNotice(string oldAddress, string newAddress) => Build(oldAddress,
        "Your account email is changing",
        $"Your account email is being changed to {newAddress}. Once that address is confirmed, notifications and password resets go there.",
        footer: NotYou);

    public static EmailMessage ConfirmNewAccountEmail(string newAddress, Uri link) => Build(newAddress,
        "Confirm your new email address",
        "Confirm this address to make it the email of your account.",
        link: link, linkText: "Confirm new email address",
        footer: "If you didn't ask for this, ignore this email.");

    public static EmailMessage EmailChangeToExistingAccount(string to) => Build(to,
        "Someone tried to use your email for another account",
        "Someone asked to change the email of another account to this address, but this address already has an account. Nothing was changed.",
        footer: "If this was you, use another address, or delete the account with this address first. If it wasn't you, you can ignore this email.");

    public static EmailMessage DailyEmailLimitReached(string to, int dailyLimit) => Build(to,
        "Daily email limit reached",
        $"The server sent {dailyLimit} emails today. Invitations and email changes are refused until midnight UTC. Security emails, confirmations and password resets are still sent.",
        footer: "If this is unexpected, check the activity log for accounts that send many invitations or email changes.");

    public static EmailMessage AccountEmailChanged(string to, string newAddress) => Build(to,
        "Your account email was changed",
        $"The email of your account is now {newAddress}. Notifications and login password resets go to this address.",
        footer: NotYou);

    public static EmailMessage FailedAuthKeyCheck(string to, DateTime attemptedAtUtc) => Build(to,
        "Blocked change to your account",
        $"On {Format(attemptedAtUtc)} someone signed in to your account tried to change something without your master password. The change was blocked.",
        footer: "Someone may know your login password. Change it now and review your devices in Settings.");

    public static EmailMessage ItemsExported(string to, int itemCount, bool encrypted, DateTime exportedAtUtc) => Build(to,
        "Items were exported from your account",
        $"{itemCount} item(s) were exported to {(encrypted ? "an encrypted" : "an unencrypted")} file on {Format(exportedAtUtc)}.",
        footer: NotYou);

    public static EmailMessage AccountDeleted(string to, DateTime deletedAtUtc) => Build(to,
        "Your account was deleted",
        $"Your Family Vault account, its keys and its personal data were deleted on {Format(deletedAtUtc)}. You can register again with this address at any time.",
        footer: "If you didn't do this, someone had your login password and your master password. Contact the family member who runs this server.");

    public static EmailMessage AccountDeletedByAdministrator(string to, DateTime deletedAtUtc) => Build(to,
        "Your account was deleted",
        $"The administrator of this Family Vault server deleted your account, its keys and its personal data on {Format(deletedAtUtc)}. You can register again with this address at any time.",
        footer: "This is done when someone asks for it because they can no longer open their account. If you didn't ask for it, contact the person who runs this server.");

    public static EmailMessage AccountKeysRotated(string to, DateTime rotatedAtUtc) => Build(to,
        "Your encryption keys were replaced",
        $"All encryption keys of your account were replaced on {Format(rotatedAtUtc)}. Other devices were signed out.",
        footer: NotYou);

    public static EmailMessage VaultKeyRotated(string to, string rotatedBy, DateTime rotatedAtUtc) => Build(to,
        "A shared vault got a new key",
        $"{rotatedBy} replaced the key of a shared vault you are in on {Format(rotatedAtUtc)}, because someone's access ended. Nothing changes for you: your devices use the new key from now on.",
        footer: "If nobody should have lost access to this vault, ask its managers who was removed.");

    public static EmailMessage SessionReuseDetected(string to, DateTime detectedAtUtc) => Build(to,
        "We signed out a session",
        $"On {Format(detectedAtUtc)} an old sign-in session of your account was used again, which can mean it was copied. We signed that session out on all devices that shared it.",
        footer: "If you didn't expect this, change your login password and review your devices in Settings.");

    public static EmailMessage AddedToFamily(string to, string familyName) => Build(to,
        $"You joined the family \"{familyName}\"",
        $"You are now a member of the family \"{familyName}\". Vault managers can now give you access to the family's vaults.",
        footer: "If you don't recognise this family, leave it in Families.");

    public static EmailMessage AddedToVault(string to, string invitedBy) => Build(to,
        "You were invited to a shared vault",
        $"{invitedBy} invited you to a shared vault. Open {ProductName} within {VaultErrors.InvitationLifetimeDays} days to accept the invitation.",
        footer: "If you don't know this person, decline the invitation.");

    public static EmailMessage VaultAccessGranted(string to) => Build(to,
        "You now have access to a shared vault",
        $"A manager of a shared vault you accepted gave you its key. Open {ProductName} to see what's inside.",
        footer: "If you don't expect this, leave the vault from its page.");

    public static EmailMessage VaultAccessEnded(string to, string memberName) => Build(to,
        "Someone's access to a shared vault ended",
        $"The access of {memberName} to a vault you manage reached its end date, so they can no longer open it. Open {ProductName} to finish removing them: your device then changes the vault's key.",
        footer: "They may still remember what they saw. Change shared passwords at the actual services if needed.");

    public static EmailMessage VaultMemberLeft(string to, string memberName) => Build(to,
        "Someone left a shared vault",
        $"{memberName} is no longer a member of a vault you manage. Open {ProductName} to finish removing them: your device then changes the vault's key.",
        footer: "They may still remember what they saw. Change shared passwords at the actual services if needed.");

    public static EmailMessage VaultOwnershipReceived(string to) => Build(to,
        "You are now the owner of a shared vault",
        $"The owner of a vault you manage left it and handed it over to you. Open {ProductName} to see it.",
        footer: "As the owner you can't be removed from the vault. When you leave it, you hand it over to another manager.");

    public static EmailMessage FamilyInvitationAccepted(string to, string memberName, string familyName) => Build(to,
        $"{memberName} joined the family \"{familyName}\"",
        $"{memberName} accepted your invitation to the family \"{familyName}\". Open {ProductName}: it asks you to confirm before it adds them to the vaults you chose when you invited them.",
        footer: "Joining a family never opens a vault by itself: a vault's managers add people to it.");

    public static EmailMessage FamilyInvitationDeclined(string to, string memberName, string familyName) => Build(to,
        $"{memberName} declined to join \"{familyName}\"",
        $"{memberName} declined your invitation to the family \"{familyName}\".",
        footer: "You can invite them again from the family's page.");

    public static EmailMessage RemovedFromFamily(string to, string familyName) => Build(to,
        $"You were removed from the family \"{familyName}\"",
        $"You are no longer a member of the family \"{familyName}\", and no longer a member of its vaults. Your own vaults aren't affected.",
        footer: "If you think this is a mistake, ask the family's owner or an admin.");

    public static EmailMessage FamilyOwnershipGiven(string to, string familyName, string newOwnerName) => Build(to,
        $"You transferred the family \"{familyName}\"",
        $"{newOwnerName} is now the owner of the family \"{familyName}\". You stay in the family as an admin.",
        footer: "If you didn't do this, change your passwords and review your devices in Settings.");

    public static EmailMessage FamilyOwnershipReceived(string to, string familyName) => Build(to,
        $"You are now the owner of \"{familyName}\"",
        $"The ownership of the family \"{familyName}\" was transferred to you.",
        footer: "As the owner you can also delete the family or transfer it again.");

    public static EmailMessage FamilyInvitation(string to, string familyName, string invitedBy, Uri link) => Build(to,
        $"{invitedBy} invited you to the family \"{familyName}\"",
        $"{invitedBy} invited you to join the family \"{familyName}\" on {ProductName}. The invitation is open for {FamilyErrors.InvitationLifetimeDays} days.",
        link: link, linkText: "View invitation",
        footer: "If you don't know this person, ignore this email.");

    private static string Format(DateTime utc) =>
        DateTime.SpecifyKind(utc, DateTimeKind.Utc).ToString("yyyy-MM-dd HH:mm 'UTC'", CultureInfo.InvariantCulture);

    private static EmailMessage Build(string to, string subject, string body, string footer, Uri? link = null, string? linkText = null)
    {
        var text = new StringBuilder()
            .AppendLine(body)
            .AppendLine();
        if (link is not null)
            text.AppendLine($"{linkText}: {link.AbsoluteUri}").AppendLine();
        text.AppendLine(footer)
            .AppendLine()
            .Append("— ").Append(ProductName);

        var html = new StringBuilder()
            .Append("<!doctype html><html><body style=\"font-family:Roboto,Arial,sans-serif;color:#4D4D4D\">")
            .Append("<p>").Append(Encode(body)).Append("</p>");
        if (link is not null)
            html.Append("<p><a href=\"").Append(Encode(link.AbsoluteUri)).Append("\">").Append(Encode(linkText!)).Append("</a></p>");
        html.Append("<p>").Append(Encode(footer)).Append("</p>")
            .Append("<p>— ").Append(Encode(ProductName)).Append("</p>")
            .Append("</body></html>");

        return new EmailMessage(to, $"{ProductName}: {subject}", text.ToString(), html.ToString());
    }

    private static string Encode(string value) => WebUtility.HtmlEncode(value);
}