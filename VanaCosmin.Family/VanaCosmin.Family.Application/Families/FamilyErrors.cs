namespace VanaCosmin.Family.Application.Families;

public static class FamilyErrors
{
    public const string ConflictKey = "Conflict";

    public const string AlreadyMemberKey = "AlreadyMember";
    public const string InvitationGoneKey = "InvitationGone";
    public const string EmailNotConfirmedKey = "EmailNotConfirmed";
    public const string EmailMismatchKey = "EmailMismatch";
    public const int MaxNameLength = 100;

    public const string Name = "Enter a family name of at most 100 characters.";
    public const int InvitationLifetimeDays = 7;
    public const int MaxPlannedVaults = 20;

    public const int PlannedVaultsWindowDays = 30;

    public const string OwnerRole = "The owner's role can't be changed here: transfer the ownership instead.";
    public const string NotMember = "This person isn't in the family.";
    public const string RemoveOwner = "The owner can't be removed from the family.";
    public const string RemoveSelf = "To leave the family, use Leave family in its settings.";
    public const string NewOwner = "Pick another member of the family as the new owner.";
    public const string Email = "Enter a valid email address of at most 256 characters.";
    public const string Role = "Invite people as Admin or Member; there is only one Owner.";
    public const string PlannedVaults = "Pick at most 20 family vaults that you manage, each once.";
    public const string AlreadyMember = "This person is already in the family.";
    public const string InvitationGone = "This invitation is no longer valid. Ask for a new one.";
    public const string EmailNotConfirmed = "Confirm your email address first, then accept the invitation.";
    public const string EmailMismatch = "This invitation was sent to another email address. Sign in with that address to accept it.";
    public const string Conflict = "Someone else changed this family. Reload it and try again.";
    public const string OwnerLeave = "Transfer the ownership to another member before leaving the family.";
    public const string LeaveManagers = "You're the only manager of some family vaults. Make someone else a manager of each first.";
    public const string DeleteVaults = "Delete the family's vaults first. Only their managers can, since only they hold their keys.";
}