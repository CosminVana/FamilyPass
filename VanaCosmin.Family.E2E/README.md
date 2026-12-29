# End-to-end smoke tests

Playwright tests that drive the real web app (Vite dev server) against the real API and a **throwaway SQL Server
database** created and migrated for each run. They cover the multi-user flows unit tests can't:

| File | Scenario |
|---|---|
| `01-register-and-items` | Register → confirm email (link from the pickup directory) → sign in → unlock → create, search and edit an item → lock → unlock. |
| `02-shared-vault` | Two users: shared vault → invite → accept → automatic key delivery → the other reads the item → remove → key rotation → S8 report. |
| `03-family` | Family: create → invite an unregistered email → register and accept → add to a family vault → remove from the family. |
| `04-master-password-change` | Change the master password → sign in on a second browser context → unlock with the new one. |
| `05-no-plaintext-stored` | **The main privacy check:** every text and binary column of every table, and the API log, are scanned for the passwords, titles, notes, vault names and master passwords the scenarios typed. |
| `06-auth-key-required` | A change without `X-Auth-Key` (or with a wrong one) is refused with 403, straight at the API. |

The scenarios build on each other (05 scans what 01–04 typed; 06 signs in as an account from 01), so they run in
file order in one worker.

## Running

Prerequisites: everything the app needs locally (see the root README: .NET 10 SDK, `dotnet-ef` 10.x, Node LTS, the
ASP.NET Core HTTPS development certificate), a **SQL Server reachable with Windows authentication** and, once,
Playwright's Chromium (`npx playwright install chromium`).

```powershell
cd VanaCosmin.Family.E2E
npm ci
npm run e2e            # or: npm run e2e:headed
```

One command starts everything: `support/start-api.ts` creates and migrates the run's database
(`VanaCosmin.Family-E2E-<run id>`), then runs the API on https://localhost:7111; the web app runs on
http://localhost:5174 and proxies `/api` to it. The global teardown drops the database.

| Environment variable | Default | Use |
|---|---|---|
| `E2E_SQL_SERVER` | `(localdb)\MSSQLLocalDB` | SQL Server instance for the throwaway database (e.g. your machine name). |
| `E2E_API_PORT`, `E2E_WEB_PORT` | 7111, 5174 | Ports, if those are taken. |
| `E2E_KEEP_DB` | unset | Keep the database after the run (to look at it after a failure). |

Each run writes to `.e2e/<run id>/`: the emails the API sent (`emails/*.eml`, read by the tests to follow the
confirmation and invitation links), the API's console output (`api.log`, scanned by 05), and the values the scenarios
typed (`secrets.json`, `accounts.json`). The folder is ignored by git; delete it when you like.

The API runs as `Development` with test overrides (environment variables, see `support/runEnv.ts`): a random JWT
secret and server key, emails to the pickup directory, the OWASP-minimum Argon2id cost for **login** passwords (the client still
uses its built-in KDF defaults for the master password, 5.1), no Have I Been Pwned check and relaxed rate limits.

## Helpers and their tests

`support/email.ts` (reads `.eml` files and finds links), `support/runState.ts` (values shared between scenarios) and
`support/secretScan.ts` + `support/database.ps1` (the scan and the database clean-up). Their unit tests run without a
browser: `npm run test:unit`. `npm run typecheck` checks everything.

Locator notes: MUI adds a hidden ` *` to the labels of required fields, so `getByLabel` uses anchored regexes for
them; masked password inputs have no ARIA role; buttons with a `to` are links. A full page load locks the app (keys
live in memory only), and nothing polls, so `relock()` (load a page, unlock) is how a user's app picks up another
user's changes.
