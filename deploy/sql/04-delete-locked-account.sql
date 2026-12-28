:on error exit
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

DECLARE @Email nvarchar(256) = N'$(Email)';
DECLARE @Execute bit = $(Execute);
DECLARE @UserId uniqueidentifier, @NormalizedEmail nvarchar(256);

SELECT @UserId = Id, @NormalizedEmail = NormalizedEmail
FROM dbo.AspNetUsers
WHERE NormalizedEmail = UPPER(@Email);

IF @UserId IS NULL
    THROW 50001, N'No account has this email address.', 1;

IF EXISTS (
    SELECT 1
    FROM dbo.FamilyMembers own
    WHERE own.UserId = @UserId AND own.Role = 1
      AND EXISTS (SELECT 1 FROM dbo.FamilyMembers other WHERE other.FamilyId = own.FamilyId AND other.UserId <> @UserId))
BEGIN
    SELECT f.Id AS FamilyId, f.Name
    FROM dbo.Families f
    JOIN dbo.FamilyMembers m ON m.FamilyId = f.Id AND m.UserId = @UserId AND m.Role = 1;
    THROW 50002, N'The user owns a family with other members: make another member Owner first (deploy/README.md).', 1;
END

BEGIN TRANSACTION;

DECLARE @Families TABLE (Id uniqueidentifier PRIMARY KEY);
INSERT INTO @Families (Id)
SELECT m.FamilyId
FROM dbo.FamilyMembers m
WHERE m.UserId = @UserId
  AND NOT EXISTS (SELECT 1 FROM dbo.FamilyMembers o WHERE o.FamilyId = m.FamilyId AND o.UserId <> @UserId);

DECLARE @Vaults TABLE (Id uniqueidentifier PRIMARY KEY);
INSERT INTO @Vaults (Id)
SELECT v.Id
FROM dbo.Vaults v
WHERE v.OwnerUserId = @UserId
   OR v.OwnerFamilyId IN (SELECT Id FROM @Families)
   OR (EXISTS (SELECT 1 FROM dbo.VaultMembers m WHERE m.VaultId = v.Id AND m.UserId = @UserId)
       AND NOT EXISTS (SELECT 1 FROM dbo.VaultMembers o WHERE o.VaultId = v.Id AND o.UserId <> @UserId));

DECLARE @Counts TABLE (What nvarchar(100), Rows int);

DELETE p FROM dbo.UserItemPreferences p JOIN dbo.Items i ON i.Id = p.ItemId WHERE i.VaultId IN (SELECT Id FROM @Vaults);
INSERT INTO @Counts VALUES (N'Favorites in deleted vaults', @@ROWCOUNT);
DELETE r FROM dbo.ItemRevisions r JOIN dbo.Items i ON i.Id = r.ItemId WHERE i.VaultId IN (SELECT Id FROM @Vaults);
INSERT INTO @Counts VALUES (N'Item revisions', @@ROWCOUNT);
DELETE FROM dbo.Items WHERE VaultId IN (SELECT Id FROM @Vaults);
INSERT INTO @Counts VALUES (N'Items (including trashed)', @@ROWCOUNT);
UPDATE dbo.Folders SET ParentFolderId = NULL WHERE VaultId IN (SELECT Id FROM @Vaults);
DELETE FROM dbo.Folders WHERE VaultId IN (SELECT Id FROM @Vaults);
INSERT INTO @Counts VALUES (N'Folders', @@ROWCOUNT);
DELETE FROM dbo.VaultMembers WHERE VaultId IN (SELECT Id FROM @Vaults);
INSERT INTO @Counts VALUES (N'Memberships of deleted vaults (all members)', @@ROWCOUNT);
DELETE FROM dbo.Vaults WHERE Id IN (SELECT Id FROM @Vaults);
INSERT INTO @Counts VALUES (N'Vaults', @@ROWCOUNT);

DELETE FROM dbo.FamilyInvitations WHERE FamilyId IN (SELECT Id FROM @Families);
DELETE FROM dbo.FamilyMembers WHERE FamilyId IN (SELECT Id FROM @Families);
DELETE FROM dbo.Families WHERE Id IN (SELECT Id FROM @Families);
INSERT INTO @Counts VALUES (N'Families', @@ROWCOUNT);

DELETE FROM dbo.VaultMembers WHERE UserId = @UserId;
INSERT INTO @Counts VALUES (N'Memberships in other vaults', @@ROWCOUNT);
DELETE FROM dbo.FamilyMembers WHERE UserId = @UserId;
INSERT INTO @Counts VALUES (N'Memberships in other families', @@ROWCOUNT);
DELETE FROM dbo.FamilyInvitations WHERE AcceptedUserId = @UserId OR NormalizedEmail = @NormalizedEmail;
INSERT INTO @Counts VALUES (N'Invitations to the user', @@ROWCOUNT);
UPDATE dbo.FamilyInvitations SET RevokedAt = SYSUTCDATETIME()
WHERE InvitedByUserId = @UserId AND AcceptedAt IS NULL AND DeclinedAt IS NULL AND RevokedAt IS NULL;
INSERT INTO @Counts VALUES (N'Pending invitations sent by the user (revoked)', @@ROWCOUNT);

DELETE FROM dbo.UserItemPreferences WHERE UserId = @UserId;
DELETE FROM dbo.UserPreferences WHERE UserId = @UserId;
DELETE FROM dbo.UserKeys WHERE UserId = @UserId;
INSERT INTO @Counts VALUES (N'User keys', @@ROWCOUNT);
DELETE FROM dbo.RefreshTokens WHERE UserId = @UserId;
INSERT INTO @Counts VALUES (N'Sessions (refresh tokens)', @@ROWCOUNT);
DELETE FROM dbo.AspNetUserTokens WHERE UserId = @UserId;
DELETE FROM dbo.AspNetUserLogins WHERE UserId = @UserId;
DELETE FROM dbo.AspNetUserClaims WHERE UserId = @UserId;
DELETE FROM dbo.AspNetUserRoles WHERE UserId = @UserId;
DELETE FROM dbo.AspNetUsers WHERE Id = @UserId;
INSERT INTO @Counts VALUES (N'Account', @@ROWCOUNT);

UPDATE dbo.AuditLogs
SET IpAddress = NULL,
    UserAgent = NULL,
    Details = CASE WHEN ISJSON(Details) = 1
                   THEN JSON_MODIFY(JSON_MODIFY(Details, '$.deviceName', NULL), '$.email', NULL)
                   ELSE Details END
WHERE ActorUserId = @UserId OR (TargetType = 1 AND TargetId = @UserId);
INSERT INTO @Counts VALUES (N'Audit entries anonymized', @@ROWCOUNT);
INSERT INTO dbo.AuditLogs (Id, ActorUserId, Action, TargetType, TargetId, Timestamp, IpAddress, UserAgent, Details)
VALUES (NEWID(), NULL, 57, 1, @UserId, SYSUTCDATETIME(), NULL, NULL, NULL);

SELECT What, Rows FROM @Counts;

IF @Execute = 1
BEGIN
    COMMIT TRANSACTION;
    PRINT N'Deleted account ' + CONVERT(nvarchar(36), @UserId) + N'.';
END
ELSE
BEGIN
    ROLLBACK TRANSACTION;
    PRINT N'Dry run: nothing was changed. Run again with Execute="1" to delete account ' + CONVERT(nvarchar(36), @UserId) + N'.';
END
GO
