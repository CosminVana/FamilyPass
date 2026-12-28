:on error exit
SET NOCOUNT ON;

DECLARE @file nvarchar(400) = N'$(BackupFolder)\$(DatabaseName)_' + FORMAT(SYSUTCDATETIME(), 'yyyyMMdd_HHmmss') + N'.bak';

BEGIN TRY
    BACKUP DATABASE [$(DatabaseName)]
        TO DISK = @file
        WITH COMPRESSION, CHECKSUM, INIT,
             ENCRYPTION (ALGORITHM = AES_256, SERVER CERTIFICATE = FamilyVaultTde);

    RESTORE VERIFYONLY FROM DISK = @file WITH CHECKSUM;
END TRY
BEGIN CATCH
    THROW;
END CATCH
GO
