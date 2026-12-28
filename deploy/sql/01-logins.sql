:on error exit
SET NOCOUNT ON;

USE [master];
IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'$(AppLogin)')
    CREATE LOGIN [$(AppLogin)] WITH PASSWORD = N'$(AppPassword)', CHECK_POLICY = ON, DEFAULT_DATABASE = [$(DatabaseName)];
IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'$(MigratorLogin)')
    CREATE LOGIN [$(MigratorLogin)] WITH PASSWORD = N'$(MigratorPassword)', CHECK_POLICY = ON, DEFAULT_DATABASE = [$(DatabaseName)];
GO

USE [$(DatabaseName)];

IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'$(AppLogin)')
    CREATE USER [$(AppLogin)] FOR LOGIN [$(AppLogin)];
ALTER ROLE db_datareader ADD MEMBER [$(AppLogin)];
ALTER ROLE db_datawriter ADD MEMBER [$(AppLogin)];
GRANT EXECUTE TO [$(AppLogin)];

IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'$(MigratorLogin)')
    CREATE USER [$(MigratorLogin)] FOR LOGIN [$(MigratorLogin)];
ALTER ROLE db_owner ADD MEMBER [$(MigratorLogin)];
GO

SELECT r.name AS role_name
FROM sys.database_role_members m
JOIN sys.database_principals r ON r.principal_id = m.role_principal_id
JOIN sys.database_principals u ON u.principal_id = m.member_principal_id
WHERE u.name = N'$(AppLogin)';
SELECT permission_name, state_desc
FROM sys.database_permissions
WHERE grantee_principal_id = DATABASE_PRINCIPAL_ID(N'$(AppLogin)') AND permission_name <> N'CONNECT';
GO
