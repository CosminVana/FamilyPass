namespace VanaCosmin.Family.Application.Shared.Audit;

public interface IAuditDetails;

public sealed record SignInAuditDetails(string? DeviceName) : IAuditDetails;

public sealed record SessionAuditDetails(Guid SessionId, string? DeviceName) : IAuditDetails;

public sealed record StepUpAuditDetails(Guid SessionId) : IAuditDetails;

public sealed record SessionsRevokedAuditDetails(int SessionsRevoked) : IAuditDetails;

public sealed record ItemAuditDetails(Guid VaultId, int Revision) : IAuditDetails;

public sealed record ItemMoveAuditDetails(Guid FromVaultId, Guid ToVaultId) : IAuditDetails;

public sealed record FolderAuditDetails(Guid VaultId, Guid? ParentFolderId) : IAuditDetails;

public sealed record VaultAuditDetails(string VaultType) : IAuditDetails;

public sealed record VaultMemberAuditDetails(Guid MemberUserId, string Permission) : IAuditDetails;

public sealed record VaultRosterAuditDetails(int RosterVersion) : IAuditDetails;

public sealed record VaultRotationAuditDetails(int NewVersion, int ItemCount, int MemberCount) : IAuditDetails;

public sealed record AccountDeletionAuditDetails(int FamiliesLeft, int InvitationsRevoked, int SignedOutSessions) : IAuditDetails;

public sealed record ExportAuditDetails(string Format, int ItemCount, int VaultCount) : IAuditDetails;

public sealed record AccountRotationAuditDetails(int NewVersion, int RotatedVaults, int RewrappedVaults, int PendingVaults, int SignedOutSessions) : IAuditDetails;

public sealed record VaultMemberUpdateAuditDetails(Guid MemberUserId, string Permission, DateTime? ExpiresAt) : IAuditDetails;

public sealed record UserLookupAuditDetails(bool Found) : IAuditDetails;

public sealed record AuthKeyFailedAuditDetails(string CommandName, string Reason, bool EmailSent) : IAuditDetails;

public sealed record FamilyInvitationAuditDetails(Guid InvitationId, string Role) : IAuditDetails;

public sealed record FamilyMemberAuditDetails(Guid MemberUserId, string Role) : IAuditDetails;