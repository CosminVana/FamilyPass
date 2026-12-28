:on error exit
SET NOCOUNT ON;

IF DB_NAME() = N'master'
    THROW 50001, N'Connect to the FamilyVault database (-d), not master.', 1;

IF DATABASE_PRINCIPAL_ID(N'familyvault_app') IS NULL
    CREATE USER [familyvault_app] WITH PASSWORD = N'$(AppPassword)';
ALTER ROLE db_datareader ADD MEMBER [familyvault_app];
ALTER ROLE db_datawriter ADD MEMBER [familyvault_app];
GRANT EXECUTE TO [familyvault_app];

IF DATABASE_PRINCIPAL_ID(N'familyvault_migrator') IS NULL
    CREATE USER [familyvault_migrator] WITH PASSWORD = N'$(MigratorPassword)';
ALTER ROLE db_owner ADD MEMBER [familyvault_migrator];
GO

SELECT r.name AS granted
FROM sys.database_role_members m
JOIN sys.database_principals r ON r.principal_id = m.role_principal_id
WHERE m.member_principal_id = DATABASE_PRINCIPAL_ID(N'familyvault_app')
UNION ALL
SELECT permission_name
FROM sys.database_permissions
WHERE grantee_principal_id = DATABASE_PRINCIPAL_ID(N'familyvault_app') AND permission_name <> N'CONNECT';
GO
