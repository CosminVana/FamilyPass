# Deploying Family Vault

How to run Family Vault for real. It covers the operator's side of the
[security guide](../VanaCosmin.Family/VanaCosmin.Family.Documentation/SECURITY-GUIDE.md): SQL Server (6.3), and lost master
passwords, deletion and backups (7.13, 7.15).

> **Before any real family data is stored, the cryptography needs an independent review** (SECURITY-GUIDE.md 10).

## Layout

```
browser ──https──> nginx (app.example.com)
                    ├─ /         the web app (VanaCosmin.Family.FE/dist), with the CSP and security headers
                    └─ /api/     proxy ──http──> API on 127.0.0.1:5080 ──> SQL Server (least-privilege login)
```

The web app and the API **must share one origin**. The CSP only lets the app talk to `'self'`, and the refresh
cookie is `SameSite=Strict`. The development server does the same (`/api` proxy in `VanaCosmin.Family.FE/vite.config.ts`).

| File | What |
|---|---|
| [nginx/family-vault.conf](nginx/family-vault.conf) | Site (replace `app.example.com`, the certificate paths and `/srv/family-vault/web`): HTTPS, the `/api/` proxy (cookie path `/auth` → `/api/auth`), caching, access log without query strings |
| [nginx/family-vault-headers.conf](nginx/family-vault-headers.conf) | CSP and security headers for the app, installed as `/etc/nginx/snippets/family-vault-headers.conf`. Every location that serves the app must include it, because nginx drops inherited headers. A front-end unit test checks it against `src/security/csp.ts` and SECURITY-GUIDE.md 8.2 (`hostingConfig.unit.test.ts`) |
| [sql/01-logins.sql](sql/01-logins.sql) | Application login (`db_datareader`, `db_datawriter`, `EXECUTE`) and a separate migrator login |
| [sql/02-enable-tde.sql](sql/02-enable-tde.sql) | Transparent Data Encryption, and a backup of its certificate |
| [sql/03-backup.sql](sql/03-backup.sql) | Encrypted, compressed, verified full backup |
| [sql/04-delete-locked-account.sql](sql/04-delete-locked-account.sql) | Deletes an account whose master password is lost (dry run by default) |

Another host (IIS, Azure App Service with Static Web Apps, Caddy) works too, as long as it serves the app and the API
on one origin and sends exactly the headers in `family-vault-headers.conf`.

## 1. SQL Server

Requirements: SQL Server 2019+ **Standard or Enterprise**, or Azure SQL. Express and LocalDB support neither TDE nor
encrypted backups.

1. Create the database (e.g. `FamilyVault`).
2. Create the principals. Use long random passwords, or Windows accounts (in the script, replace
   `CREATE LOGIN ... WITH PASSWORD` by `CREATE LOGIN [DOMAIN\account] FROM WINDOWS`):
   ```cmd
   sqlcmd -S <server> -E -b -i deploy\sql\01-logins.sql -v DatabaseName="FamilyVault" AppLogin="familyvault_app" AppPassword="<random>" MigratorLogin="familyvault_migrator" MigratorPassword="<random>"
   ```
   The script ends by listing what the application login may do. Expect `db_datareader`, `db_datawriter` and `EXECUTE`, nothing else.
3. Apply the migrations **with the migrator login**. Either run this from `VanaCosmin.Family/`:
   ```cmd
   dotnet ef database update -p VanaCosmin.Family.Persistence -s VanaCosmin.Family.Api --connection "<migrator connection string>"
   ```
   or build a self-contained bundle (`dotnet ef migrations bundle ...`) and run that on the server.
4. Turn on TDE and **back up its certificate outside the server** (without the certificate no backup can be restored):
   ```cmd
   sqlcmd -S <server> -E -b -i deploy\sql\02-enable-tde.sql -v DatabaseName="FamilyVault" MasterKeyPassword="<random>" CertificateBackupPath="D:\SqlKeys" CertificateBackupPassword="<random>"
   ```
5. Schedule backups (section 4).

**Logs table.** The API writes its log to the `Logs` table (Serilog, `LoggingConfig:WriteToDatabase`). The sink
creates that table on first start, which the application login is not allowed to do. Choose one:
- set `LoggingConfig__WriteToDatabase=false` and let the host collect the console log; or
- start the API once with the migrator's connection string, stop it, and switch to the application login.

Every API log entry goes through the redaction enricher. Bodies, tokens and keys are never logged (SECURITY-GUIDE.md 8.1).

## 2. The API

Publish with `dotnet publish VanaCosmin.Family/VanaCosmin.Family.Api -c Release -o <folder>` and run it as a service
under a dedicated account, listening on loopback only. Configuration comes from environment variables (or Azure Key
Vault), never from `appsettings*.json`:

| Variable | Value |
|---|---|
| `ASPNETCORE_ENVIRONMENT` | `Production` |
| `ASPNETCORE_URLS` | `http://127.0.0.1:5080` (only nginx can reach it) |
| `ASPNETCORE_FORWARDEDHEADERS_ENABLED` | `true`, so the client IP (rate limits, audit, new-device emails) and the https scheme come from nginx. Safe only because the API listens on loopback |
| `AllowedHosts` | `app.example.com` |
| `ConnectionStrings__ApplicationDbContext` | The **application** login, e.g. `Server=sql.example.com;Database=FamilyVault;User ID=familyvault_app;Password=…;Encrypt=True` |
| `JwtConfig__Secret` | ≥ 32 random bytes, new for this environment |
| `JwtConfig__Issuer`, `JwtConfig__Audience` | `https://app.example.com` |
| `CorsConfig__AllowedOrigins__0` | `https://app.example.com` |
| `FrontendConfig__BaseUrl` | `https://app.example.com` (email links) |
| `EmailConfig__SenderAddress`, `EmailConfig__UserName`, `EmailConfig__Password` | Brevo SMTP (root README, "Email") |
| `LoggingConfig__WriteToDatabase` | See "Logs table" above |

**The API refuses to start** outside Development with a setting that is only safe on a developer machine, and names
every such setting in the error (`Initialization/ProductionSettings.cs`):
- `DatabaseConfig:EnableSensitiveDataLogging` switched on;
- CORS origins missing or not `https`;
- `FrontendConfig:BaseUrl` not `https`;
- `AllowedHosts` missing or `*`;
- a connection string that uses `sa`, `TrustServerCertificate=True` or `Encrypt=False`.

The other configuration checks apply too: JWT secret, Argon2id cost, `RegistrationConfig:AutoConfirmEmail`
only in Development, exact CORS origins. Swagger and EF Core sensitive data logging exist only in Development (in code,
not in configuration). HSTS is on outside Development.

**Login password hashing and memory.** Each login password hash takes `PasswordHashingConfig:MemoryKiB` (64 MiB). At
most `PasswordHashingConfig:MaxConcurrentHashes` (4) run at once; further sign-ins wait. At startup the API checks that
this peak (256 MiB by default) is at most half the memory available to the process (container or job-object limit
included). If the check fails, lower `MaxConcurrentHashes` before you lower the cost, and never go below 19 MiB / 2
iterations (SECURITY-GUIDE.md 10).

**Rate limits** (`RateLimitConfig`). The defaults suit a family: 10 credential requests per minute per IP, 5 per
email, 300 requests per minute per user, 10 user lookups per minute. They rely on the real client IP: keep
`ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` behind nginx. If all family members share one home IP, raise
`AuthPerIpPerMinute` slightly rather than turn it off.

**Health.** `GET /api/health` (through nginx) or `GET http://127.0.0.1:5080/health` returns `Healthy` (200) when the API can
reach the database, else `Unhealthy` (503). It is anonymous and returns no data. A failing check is only logged.

**Secrets.** Use fresh values per environment (SECURITY-GUIDE.md 9), and rotate them when someone who knew them leaves. Rotating `JwtConfig:Secret` signs everyone
out within the access-token lifetime (10 minutes). Vault data is unaffected.

## 3. The web app

```cmd
cd VanaCosmin.Family.FE
npm ci
npm run build
```

`npm ci` installs exactly the lockfile. With npm 11.10+, `.npmrc`'s `min-release-age=6` keeps out package versions
newer than 6 days. `npm run build` type-checks, bundles, then runs `scripts/check-build.mjs`, which checks:
- the Argon2id worker is a same-origin chunk;
- there are no inline scripts and no `data:` assets;
- no script or stylesheet loads anything from another origin.

Keep `VITE_API_BASE_URL=/api/` (the default in `.env`). Copy `dist/` to the folder nginx serves
(`/srv/family-vault/web`). Install both nginx files (`family-vault-headers.conf` as `/etc/nginx/snippets/…`).

To check a build under the production headers locally, run `npm run preview`.

## 4. Backups: retention and purge policy (SECURITY-GUIDE.md 6.3, 7.15)

| What | Policy |
|---|---|
| Schedule | Daily full backup with [sql/03-backup.sql](sql/03-backup.sql): AES-256 encrypted with the TDE certificate, compressed, checksummed and verified |
| Retention | **35 days**. A second step of the same job deletes older `.bak` files: `forfiles /p "E:\Backups\FamilyVault" /m *.bak /d -35 /c "cmd /c del @path"`. No longer-term archives |
| Purge | Data deleted in the app is gone from every backup **at most 35 days** later. This covers deleted accounts (7.15), items deleted for good, items purged from the trash after 30 days, and audit entries older than 12 months (`AuditConfig:RetentionMonths`) |
| Where | Off the database server, on storage that only the backup account can write |
| Keys | Keep the TDE certificate and private key backup, and their passwords, outside the server (e.g. a separate password manager). They are needed to restore anywhere |
| Test | Restore a backup to a separate instance at least once a quarter, and before every release |

**Restoring a backup brings deleted accounts back.** Before you restore, export the accounts deleted since the backup:
```sql
SELECT TargetId, Timestamp FROM dbo.AuditLogs WHERE Action = 57 AND Timestamp > '<backup time>';
```
After the restore, delete those accounts again, each with `sql/04-delete-locked-account.sql`. Look up the email
first: `SELECT Email FROM dbo.AspNetUsers WHERE Id = '<TargetId>'`. Also tell users that changes made after the backup
are lost. Vault data rolls back consistently, and clients warn about versions lower than they have seen (SECURITY-GUIDE.md 7.6).

Changing the retention is a policy change: update this section, and tell the family.

## 5. Accounts with a lost master password (SECURITY-GUIDE.md 7.13, 10)

A user who forgets the master password can still sign in, but can't unlock, change or delete anything. Their vault
keys are gone for good. Nobody can recover them, and this procedure doesn't try. Remove the account only when the
person asks and you have checked it is them.

1. **Identity.** Confirm the request out of band. The request must come from the account's email address, and you
   must also confirm it in person or by phone. A family Owner confirming is good. Never act on email alone.
2. **Consequences**, confirmed by the person:
   - their personal vault and every shared vault they own are deleted. Other members of those shared vaults lose
     them, so ask those members to copy what they need into another vault first (they can; 7.13);
   - their memberships in other vaults and families end;
   - families and family vaults where they are the only member are deleted;
   - they can register again with the same email afterwards, starting from nothing.
3. **Family ownership.** The script refuses while the person is Owner of a family with other members. Transfer
   ownership with the migrator login, in one transaction, after agreeing with the family who the new Owner is:
   ```sql
   BEGIN TRANSACTION;
   UPDATE dbo.FamilyMembers SET Role = 2 WHERE FamilyId = '<family>' AND UserId = '<old owner>';
   UPDATE dbo.FamilyMembers SET Role = 1 WHERE FamilyId = '<family>' AND UserId = '<new owner>' AND Status = 2;
   -- Expect exactly one row from each statement, then:
   COMMIT;
   ```
4. **Dry run**, then the deletion, with the migrator login:
   ```cmd
   sqlcmd -S <server> -E -b -i deploy\sql\04-delete-locked-account.sql -v Email="person@example.com" Execute="0"
   sqlcmd -S <server> -E -b -i deploy\sql\04-delete-locked-account.sql -v Email="person@example.com" Execute="1"
   ```
   The dry run lists what would be deleted and rolls back. The real run does the same in one transaction and
   commits. Audit entries keep the user ID but lose IPs, user agents, device names and emails. An `AccountDeleted`
   entry without an actor records the deletion (needed after a backup restore, section 4).
5. The person's data leaves the backups within the retention period (section 4).
6. Ask the other members of their vaults to rotate any real-world passwords the person could have seen
   (SECURITY-GUIDE.md 2, "Removed member").

The script was checked against a SQL Server 2025 LocalDB database: no account, refusal for a family Owner, dry run,
and deletion leaving other users' vaults, favorites and families intact. `02` and `03` stop on LocalDB at the edition
check (TDE and backup encryption need Standard or Enterprise), so run them once on a test server before relying on them.

## 6. Release checks

- [ ] `npm audit --omit=dev` clean (front end); `dotnet list package --vulnerable --include-transitive --source https://api.nuget.org/v3/index.json` clean (back end).
- [ ] The full check: `scripts/verify.ps1`, browser tests included, and the E2E suite (`VanaCosmin.Family.E2E`, root README).
- [ ] `npm run build` in CI (`.github/workflows/ci.yml`) is green.
- [ ] The API starts in `Production` with the application login, and `GET /api/health` is `Healthy`.
- [ ] Response headers of `https://app.example.com/` match `family-vault-headers.conf`. Check with `curl -I`, or with
      the browser's network panel: no CSP violations in the console.
- [ ] A backup restores on a separate instance.
- [ ] New secrets in this environment, never used anywhere else.
- [ ] TDE and encrypted backups work on this SQL Server edition.
- [ ] CI actions are pinned to commit SHAs.
- [ ] The independent cryptographic review is done, and its findings are fixed.
