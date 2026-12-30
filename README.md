# FamilyPass

Zero-knowledge family password manager: ASP.NET Core API (`VanaCosmin.Family/`) + React front-end (`VanaCosmin.Family.FE/`).

- How the data is protected: [SECURITY-GUIDE.md](VanaCosmin.Family/VanaCosmin.Family.Documentation/SECURITY-GUIDE.md).
- How to use the product, feature by feature, and how each feature works behind: [PRODUCT-GUIDE.md](VanaCosmin.Family/VanaCosmin.Family.Documentation/PRODUCT-GUIDE.md).
- Front-end setup and conventions: [VanaCosmin.Family.FE/README.md](VanaCosmin.Family.FE/README.md).
- What a deployment needs (database logins, encryption, backups, production settings, lost master passwords): [Release hardening and run guide](VanaCosmin.Family/VanaCosmin.Family.Documentation/PRODUCT-GUIDE.md#release-hardening-and-run-guide).
- What you may do with the code: [License](#license).

> Not ready for real family data until an **independent cryptographic review** has been done (SECURITY-GUIDE.md 10).

## Running locally

Prerequisites (a fresh machine):

| Tool | Version | Notes |
|---|---|---|
| .NET SDK | 10.0 | `dotnet --version` |
| `dotnet-ef` | 10.0.16 | `dotnet tool install --global dotnet-ef --version 10.0.16`. The same version as EF Core in `Directory.Packages.props` |
| SQL Server | 2019+ (Developer, Express or LocalDB) | Windows authentication. The connection string is `ConnectionStrings:ApplicationDbContext` in `VanaCosmin.Family.Api/appsettings.json`. Point it at your server, or override it with user-secrets |
| Node.js | LTS (24.15+) with npm 12.2.3 | `npm install --global npm@12.2.3`. Older versions than 11.10 ignore `.npmrc`'s `min-release-age` supply-chain delay |
| PowerShell | 5.1+ | for `scripts/*.ps1` |

1. Configure the secrets (once per machine, see below). Without email credentials, Development writes emails as
   `.eml` files to `VanaCosmin.Family.Api/App_Data/Emails` (the confirmation link is in there).
2. Apply migrations: from `VanaCosmin.Family/` run
   `dotnet ef database update -p VanaCosmin.Family.Persistence -s VanaCosmin.Family.Api`.
3. Install the front-end packages from the lockfile: `npm ci` in `VanaCosmin.Family.FE/`.
4. Start both apps: `.\start.ps1` from the root folder, or double-click `start.cmd` (both call `scripts\start.ps1`; API https://localhost:7011 with Swagger, web app http://localhost:5173; each in its own window; Enter stops both; `-Browser` opens the web app, `-NoWait` leaves them running). Or by hand: the API with `dotnet run --project VanaCosmin.Family/VanaCosmin.Family.Api --launch-profile https`, and in `VanaCosmin.Family.FE/` `npm ci` then `npm run dev`.
5. Start over with an empty database: stop the apps, then `.\scripts\reset-db.ps1` (`-DryRun` shows what it would delete). It only works on a database on this machine. It drops the database, re-applies every migration (which puts back the seed roles) and empties `App_Data/Emails`.

`GET https://localhost:7011/health` answers `Healthy` when the API can reach its database.

## Running the tests

| What | Command | Notes |
|---|---|---|
| Everything a commit needs | `.\scripts\verify.ps1` (repo root) | Back-end build and tests; front-end type check, lint, unit tests and production build. `-FeBrowser` adds the browser tests; `-Quick` skips the build; `-Target be\|fe`, `-Filter`, `-FeFilter` narrow it down |
| Back end | `dotnet test` in `VanaCosmin.Family/` | Unit, SQLite integration, in-memory API and architecture tests |
| Front-end unit tests | `npm run test:run` in `VanaCosmin.Family.FE/` | Plain Node, ~15 s |
| Front-end browser tests | `npm run test:browser` | Vitest browser mode (Playwright Chromium: `npx playwright install chromium` once) |
| Front-end lint and build | `npm run lint`, `npm run build` | The build also checks its output (`scripts/check-build.mjs`) |
| Production CSP in a real browser | `npm run verify:csp` | Builds and loads the app under the production headers |
| End-to-end | `npm run e2e` in `VanaCosmin.Family.E2E/` | See below |

All these checks run locally. The browser and E2E suites run before a release. Sonar analyses the code on GitHub when someone starts it, see below.

### End-to-end tests

`VanaCosmin.Family.E2E/` holds Playwright smoke tests of the critical multi-user flows. They start the API
with a throwaway database and the web app themselves: `cd VanaCosmin.Family.E2E`, `npm ci`, once
`npx playwright install chromium`, then `npm run e2e`. They need a SQL Server reachable with Windows authentication
(`E2E_SQL_SERVER`, default `localhost`). Scenario 5 is the main privacy check: no plaintext secret in any table or in the
API log. Details: [VanaCosmin.Family.E2E/README.md](VanaCosmin.Family.E2E/README.md).

## Code analysis (Sonar)

[SonarQube Cloud](https://sonarcloud.io/project/overview?id=CosminVana_FamilyPass) analyses the back end, the front end, the end-to-end tests and the scripts of `main` on GitHub (`.github/workflows/sonar.yml`). It runs **only on demand**, never on a push: `gh workflow run sonar.yml`, or **Run workflow** on the Actions page.

- **The findings are private:** the Sonar project is private, but everything on this repository's GitHub pages is public. So the workflow must not print findings: it hides the build warnings, writes no summary, and doesn't run on pull requests, where Sonar would comment. Sonar's Free plan covers 50,000 private lines; tests and EF migrations don't count.
- **Reading them:** the Sonar project page, or `.\scripts\sonar-findings.ps1`. The script needs a personal Sonar token (My account, Access Tokens): run it once with `-SaveToken`. It stores the token encrypted for your Windows account, outside the repository.
- **Signing in from GitHub:** the workflow gets a login from Sonar that lasts 30 minutes, so the repository holds no Sonar token. This needs "Enable secretless analysis for GitHub Actions" in the Sonar organization settings (Analysis).
- **Automatic Analysis must stay off** in the Sonar project (Administration, Analysis Method). It doesn't cover the C# code, and Sonar refuses the workflow's analysis while it is on.
- A failed quality gate makes the run fail. EF migrations, test coverage and the style hints of the .NET analyzers are left out.

## Secrets

Secrets are **never** committed to `appsettings*.json`. The API refuses to start when one is missing and names the missing setting.

| Setting | Purpose | Requirement |
|---|---|---|
| `JwtConfig:Secret` | Signs access tokens (HS256, 10-minute lifetime) | ≥ 32 bytes, random |
| `ServerKeyConfig:Key` | Second encryption of every user's account key, so a copied database can't be used to guess master passwords (SECURITY-GUIDE.md 5.7). Not needed when a key vault is configured. | exactly 32 random bytes in base64 |
| `EmailConfig:Password` | SMTP password / Brevo SMTP key (deployed environments, or Development with `DeliveryMethod=Smtp`; Development writes `.eml` files by default). See *Email* below. | as issued by the mail provider |

Refresh tokens are opaque random values stored hashed in the database, so they need no secret.

**Local development** uses [user-secrets](https://learn.microsoft.com/aspnet/core/security/app-secrets) (stored in your user profile, outside the repository). From `VanaCosmin.Family/VanaCosmin.Family.Api/` run, with your own random value:

```powershell
dotnet user-secrets set "JwtConfig:Secret" "<at least 32 random bytes, e.g. 64 base64 characters>"
```

One way to produce a value (PowerShell 7 / .NET): `[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))`.

**Deployed environments** use environment variables (`JwtConfig__Secret`, `ServerKeyConfig__Key`, `EmailConfig__Password`) or Azure Key Vault. Never reuse development values.

### Server key

The API takes the server key from one of two places:

| Configured | Source |
|---|---|
| `ServerKeyConfig:KeyVaultUri` is empty | `ServerKeyConfig:Key` (user-secrets, environment variable, or any other configuration source) |
| `ServerKeyConfig:KeyVaultUri` is set, e.g. `https://my-vault.vault.azure.net/` | Always the Key Vault secret named in `ServerKeyConfig:KeyVaultSecretName` (default `FamilyPassServerKey`). A configured `Key` is ignored |

```powershell
dotnet user-secrets set "ServerKeyConfig:Key" ([Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)))
```

- **Back the key up, apart from the database backups.** Without it nobody can unlock their vaults, and it can't be recreated.
- **Never change it while there are accounts.** The API refuses to start with a key that doesn't match the database.
- **To move to Key Vault,** store the *same* base64 value as the secret, give the API's identity the "Key Vault Secrets User" role, then set `ServerKeyConfig:KeyVaultUri`. The API signs in to Azure with `DefaultAzureCredential` (managed identity when deployed, `az login` locally). It reads the secret once, at start-up, and doesn't start if it can't.

## The administrator

A global administrator gets **Settings → Administration** in the app, with two things:

- **Check the settings:** whether every setting is safe, for example before people join. It only reports: the API also runs
  with an unsafe setting, except for those that stop it from starting (see `ProductionSettings.cs`). In Development some
  checks always fail, such as the environment and the address. Elsewhere the address must be your own public one.
  `GET /setting-checks` returns the same as JSON.
- **Delete someone's account**, when they lost their master password. It asks for your login password, never deletes anything
  that others still use, and tells the person by email. First confirm by phone or in person that they asked for it.

The app can't make anyone an administrator. Run this on the database, then sign out and in again:

```sql
INSERT INTO AspNetUserRoles (UserId, RoleId)
SELECT u.Id, r.Id FROM AspNetUsers u CROSS JOIN AspNetRoles r
WHERE u.NormalizedEmail = UPPER(N'you@example.com') AND r.Name = N'GlobalAdministrator';
```

Give the role to as few accounts as possible, with long passwords: it can delete any account, though it can't read one.

## Other security-relevant configuration

| Section | Notes |
|---|---|
| `CorsConfig:AllowedOrigins` | Exact origins only (e.g. `https://app.example.com`). `*`, wildcards or paths fail startup. Development allows `http://localhost:5173`. |
| `PasswordHashingConfig` | Argon2id cost for login passwords (default 64 MiB, 3 iterations, parallelism 1). Never below 19 MiB / 2 iterations; startup fails otherwise. `maxConcurrentHashes` (4) run at once, `queueLimit` (20) more requests wait, further ones get 429. |
| `BreachedPasswordConfig:Enabled` | Have I Been Pwned range check on new login passwords. Set to `false` for offline development. |
| `RegistrationConfig:AutoConfirmEmail` | Default `false`: new accounts must open the emailed confirmation link before they can sign in. `true` is a Development-only shortcut (startup fails elsewhere). |
| `JwtConfig` | `expiresIn` = access-token minutes (5–15, default 10); `refreshTokenLifetimeDays` (sliding, default 14); `maximumSessionDays` (a new sign-in is needed after this many days however much the session is used, default 90); `refreshCookiePath` must equal the URL prefix of the auth endpoints as the browser sees it (`/auth` when the API is at the site root); `concurrentRefreshGraceSeconds` (default 10); `stepUpMinutes` = how long the step-up claim stays valid after the login password was re-entered (1–15, default 5). |
| `EmailConfig` | `deliveryMethod` `Smtp` (default; Brevo: `host` `smtp-relay.brevo.com`, `port` 587, `enableSsl` true) or `PickupDirectory` (Development: `.eml` files in `VanaCosmin.Family.Api/App_Data/Emails`). See *Email* below. |
| `RateLimitConfig:ConfirmationResendSeconds` | Minimum seconds between confirmation emails for one address (default 60). |
| `FrontendConfig:BaseUrl` | Origin of the web app (e.g. `https://app.example.com`, no path or trailing slash), used for links in emails such as the login password reset link. Required; startup fails without it. Development uses `http://localhost:5173`. |
| `AuditConfig:RetentionMonths` | Audit rows are deleted after this period (default 12). |
| `AuditConfig:RequestInfoRetentionDays` | IP address, user agent and device name are removed from audit rows after this period (default 90). |
| `ItemsConfig:MaxRevisions` | How many previous revisions of an item are kept (default 10); older ones are deleted on every edit. |
| `ItemsConfig:TrashRetentionDays` | How long a trashed item can be restored (default 30); the daily maintenance job then deletes it with its revisions. |
| `RateLimitConfig` | Per-minute limits: `authPerIpPerMinute` (10) and `authPerEmailPerMinute` (5) for credential endpoints under `/auth`; `defaultPerUserPerMinute` (300); `lookupPerUserPerMinute` (10). 429 + `Retry-After` when exceeded. Behind a reverse proxy, configure forwarded headers so the client IP is the real one. |
| `EmailLimitsConfig` | Emails per user and hour: `emailChangesPerUserPerHour` (5), `invitationsPerUserPerHour` (30), `notificationsPerUserPerHour` (60, for each other action). `dailyLimit` (200): after that many emails in a day, invitations and email changes are refused until midnight UTC; security emails still go out. Keep it below the mail provider's quota. `alertAddress`: who is emailed when the daily limit is reached (empty: only logged). The counters are in the database, so a restart doesn't reset them. |
| `RequestLimitsConfig:MaxRequestBodyBytes` | Default request body limit (256 KiB, 413 above it). |
| `RequestLimitsConfig` (large requests) | `largeRequestBytes` (1 MiB): a request that may be larger has its auth key checked before the body is read. `maxConcurrentLargeRequests` (2) run at the same time, one per user; `largeRequestQueueLimit` (10) more wait, then 429. `largeRequestSeconds` (300): longer ones are cut off. |
| `LoggingConfig:WriteToDatabase` | Serilog `Logs` table sink (default `true`). Bodies, credentials and auth keys are never logged. |
| `LoggingConfig:RetentionDays` | Rows of the `Logs` table are deleted after this period (default 30). |
| `DatabaseConfig:EnableSensitiveDataLogging` | EF Core parameter logging; honoured **only** in Development and off by default. |

## Email

The API sends email (confirmation link, password reset, security notifications) through `IEmailService`. Deployed environments use SMTP through [Brevo](https://www.brevo.com). Everything is configuration:

| Setting | Where | Value |
|---|---|---|
| `EmailConfig:Host`, `Port`, `EnableSsl`, `SenderName` | `appsettings.json` (already set) | `smtp-relay.brevo.com`, 587, `true` (STARTTLS), `FamilyPass` |
| `EmailConfig:SenderAddress` | user-secrets / environment | A sender verified in Brevo |
| `EmailConfig:UserName` | user-secrets / environment | Brevo SMTP login ("SMTP & API" > SMTP) |
| `EmailConfig:Password` | user-secrets / environment | Brevo SMTP key (secret). Startup fails when `UserName` is set without it. |

```powershell
dotnet user-secrets set "EmailConfig:SenderAddress" "<verified sender>"
dotnet user-secrets set "EmailConfig:UserName" "<brevo smtp login>"
dotnet user-secrets set "EmailConfig:Password" "<brevo smtp key>"
dotnet user-secrets set "EmailConfig:DeliveryMethod" "Smtp"   # Development only: send for real instead of writing .eml files
```

Deployed: `EmailConfig__SenderAddress`, `EmailConfig__UserName`, `EmailConfig__Password`. `FrontendConfig:BaseUrl` must point at the web app, because emails link to it. Automated tests never send email (see `RecordingEmailTransport`).

Brevo keeps logs and copies of sent emails without a time limit unless you set a retention period for transactional logs and previews in its settings, and it can record opened emails and used links. The privacy policy in the app says so: set a period before people join, and write it in the policy.

## Front-end hosting headers

The static front-end must be served with the headers in `VanaCosmin.Family.FE/src/security/csp.ts`: `Content-Security-Policy` = `PRODUCTION_CSP` (SECURITY-GUIDE.md 8.2, including Trusted Types) and `SECURITY_HEADERS`. `npm run preview` serves the build with exactly these headers, which is the quickest way to check a build under the production policy.

## Sessions in development

The refresh token and the device code are `HttpOnly; Secure; SameSite=Strict; Path=/auth` cookies. `http://localhost:5173` → `https://localhost:7011` is cross-site, so the front-end dev server proxies the API under `/api` (same origin) and rewrites the cookie path to `/api/auth`. Keep `VITE_API_BASE_URL=/api/` in `VanaCosmin.Family.FE/.env`; the proxy target is `VITE_API_PROXY_TARGET` (default `https://localhost:7011`).

## License

Copyright 2026 Cosmin Vana. The code is available under the [PolyForm Shield License 1.0.0](LICENSE.md). This is a source-available license, not an open-source one.

- **Allowed:** reading, running, changing and sharing the code for any purpose, also at work, as long as it doesn't compete with FamilyPass.
- **Not allowed:** using the code in a product that competes with FamilyPass, even a free one.

This is only a summary; [LICENSE.md](LICENSE.md) is what applies. Third-party parts keep their own licenses: the npm and NuGet packages, the fonts, and the [EFF word list](VanaCosmin.Family.FE/src/crypto/wordlist/README.md). The web app credits what it contains on its Licenses page.
