:on error exit
SET NOCOUNT ON;

USE [master];
IF NOT EXISTS (SELECT 1 FROM sys.symmetric_keys WHERE name = N'##MS_DatabaseMasterKey##')
    CREATE MASTER KEY ENCRYPTION BY PASSWORD = N'$(MasterKeyPassword)';
IF NOT EXISTS (SELECT 1 FROM sys.certificates WHERE name = N'FamilyVaultTde')
BEGIN
    CREATE CERTIFICATE FamilyVaultTde WITH SUBJECT = N'Family Vault TDE and backup encryption';
    BACKUP CERTIFICATE FamilyVaultTde
        TO FILE = N'$(CertificateBackupPath)\FamilyVaultTde.cer'
        WITH PRIVATE KEY (FILE = N'$(CertificateBackupPath)\FamilyVaultTde.pvk',
                          ENCRYPTION BY PASSWORD = N'$(CertificateBackupPassword)');
END
GO

USE [$(DatabaseName)];
IF NOT EXISTS (SELECT 1 FROM sys.dm_database_encryption_keys WHERE database_id = DB_ID())
    CREATE DATABASE ENCRYPTION KEY WITH ALGORITHM = AES_256 ENCRYPTION BY SERVER CERTIFICATE FamilyVaultTde;
GO
ALTER DATABASE [$(DatabaseName)] SET ENCRYPTION ON;
GO

SELECT DB_NAME(database_id) AS database_name, encryption_state, key_algorithm, key_length
FROM sys.dm_database_encryption_keys
WHERE database_id = DB_ID(N'$(DatabaseName)');
GO
