namespace VanaCosmin.Family.Application.Vaults.Services;

public static class VaultInvitations
{
    public static DateTime OpenSince(DateTime now) => now.AddDays(-VaultErrors.InvitationLifetimeDays);
}