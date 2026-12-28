# env1: familypass.vanacosmin.ro on Azure and Cloudflare

Deployment plan for a small, (almost) free environment. It replaces nginx and the self-hosted SQL Server of the
[general guide](../README.md); everything else there (lost master passwords, release checks) still applies.

Assumption: the "existing server" is an **Azure SQL logical server** (`<name>.database.windows.net`). If it is a SQL
Server on a machine or VM, use the general guide's section 1 for the database instead of step 2 here.

> **No real family data before the independent cryptographic review** (SECURITY-GUIDE.md 10).

## The design

```
browser ──https──> familypass.vanacosmin.ro  (Cloudflare Worker "familypass")
                    ├─ /       web app: the static files of VanaCosmin.Family.FE/dist
                    └─ /api/*  proxy ──https──> API: Azure App Service, Linux, Free F1
                                                 └──> database FamilyVault on the existing Azure SQL server
```

| Part | Type | Cost |
|---|---|---|
| Web app | Cloudflare Worker with static assets, Free plan | 0 |
| API | Azure App Service, Linux, .NET 10, **F1** | 0 |
| Database | Azure SQL free offer (serverless), or Basic | 0, or a few dollars a month |
| Email | Brevo, as already built | 0 on its free plan |

### Why not two free Azure web apps?

- **F1 has no custom domains**: only `*.azurewebsites.net`. On Linux they start at Basic (B1). Pointing a Cloudflare
  CNAME at an F1 app doesn't work, because Azure doesn't recognise the host name.
- **The web app and the API must share one origin** (CSP `'self'`, `SameSite=Strict` cookie). Two Azure apps have two
  origins, so something must join them in front anyway.

A Worker solves both, and since it can also serve the static files, a second Azure app would only add a cold start and
use up F1's 165 MB/day bandwidth.

| Alternative | When |
|---|---|
| **API on B1 instead of F1** | The first upgrade if cold starts or quotas annoy you. Same setup: only the plan changes |
| Two Azure apps (F1 or B1) | Only if the web app must be on Azure. The Worker is still needed to join them, and the web app needs a server that sends the CSP headers |
| Azure Static Web Apps, Free | Supports a custom domain, but not your own API behind it on the Free plan |

### What F1 means in practice

- **60 CPU minutes a day** (and 3 per 5 minutes). When they run out, the API is down until the quota resets.
- **No Always On**: the API stops when idle, and the first visit then waits for it to start. The free database also
  pauses after 15 minutes and takes about a minute to resume. The first request of the day can fail; retry it.
- **1 GB of memory**, so `MaxConcurrentHashes` is 2 instead of 4. The Argon2id cost stays the same.
- Daily maintenance (trash, audit retention) runs one minute after each start, so it only runs when someone uses the app.
- No SLA, and Microsoft doesn't support F1 for production. Good for a trial; plan B1 for daily family use.
- Don't add an uptime monitor that pings `/health`: it keeps the API and database awake and uses up both quotas.

### Trust

Cloudflare terminates TLS and serves the web app's code. It could see login passwords and tokens, but not master
passwords, vault keys or items, which never leave the browser unencrypted. Whoever controls the Cloudflare account can
change the app's code, the biggest risk SECURITY-GUIDE.md 2 names. **Turn on two-factor login for Cloudflare and Azure**, and
give out no other access.

## Files

| File | What |
|---|---|
| [cloudflare/wrangler.jsonc](cloudflare/wrangler.jsonc) | Worker configuration: domain, static files, API address |
| [cloudflare/worker.js](cloudflare/worker.js) | The `/api/` proxy |
| [cloudflare/_headers](cloudflare/_headers) | CSP and security headers. No test checks this copy: update it whenever `src/security/csp.ts` changes |
| [app-settings.example.json](app-settings.example.json) | The API's settings |
| [sql/01-users-azure-sql.sql](sql/01-users-azure-sql.sql) | Least-privilege application user and migrator user |

These files have not been run yet. Step 7 is where they are proven.

## Step 1. Code change first: the real client IP

Required before real use. Requests reach the API through Cloudflare and then Azure's front end, so the API must take the
visitor's IP from Cloudflare, and accept requests only from there.

The change: a small middleware, before everything else, that
1. rejects requests whose `X-Edge-Key` header doesn't equal a configured secret (constant-time comparison; the setting
   is optional, so development and nginx hosting keep working);
2. then uses `X-Edge-Client-IP` as the client IP.

The Worker already sends both headers. Don't just raise the forwarded-headers limit instead: without the key check,
direct callers could then fake their IP.

Recommended in the same change: `EnableRetryOnFailure` on the EF Core SQL Server options, so a paused database causes
a wait rather than an error. Check code that opens its own transactions, which needs an execution strategy.

You can do steps 2 to 7 without this for a private trial.

## Step 2. Database

Run in PowerShell. Fill in the first block; the later steps use the same variables, so keep the window open.

```powershell
$sqlServer = '<existing-server>'          # without .database.windows.net
$sqlRg     = '<its-resource-group>'
$sqlAdmin  = '<server-admin-login>'
$rg        = 'rg-familypass'
$plan      = 'plan-familypass'
$api       = 'familypass-api-<suffix>'    # must be unique
$root      = 'C:\Users\cosmin.vana\Desktop\Small Projects\Family'

function New-Secret {
  $b = New-Object byte[] 48
  $r = [Security.Cryptography.RandomNumberGenerator]::Create(); $r.GetBytes($b); $r.Dispose()
  [Convert]::ToBase64String($b) -replace '[+/=]', ''
}

az login
$location = az sql server show -g $sqlRg -n $sqlServer --query location -o tsv
```

**Create the database.** Pick one:

```powershell
# A. Free offer: 100,000 vCore seconds and 32 GB a month, up to 10 databases per subscription.
#    AutoPause = never billed; when the allowance is used up, the database is offline until next month.
az sql db create -g $sqlRg -s $sqlServer -n FamilyVault --edition GeneralPurpose --family Gen5 --capacity 2 `
  --compute-model Serverless --use-free-limit true --free-limit-exhaustion-behavior AutoPause

# B. Basic: always on, so no resume delay. Check the current price for your region first.
az sql db create -g $sqlRg -s $sqlServer -n FamilyVault --service-objective Basic --backup-storage-redundancy Local
```

Start with A. If the subscription already has free databases, all of them must be in the same region.

**Create the users** (your IP must be allowed in the server's firewall; the admin password is prompted):

```powershell
$appPw = New-Secret; $migratorPw = New-Secret
$sql = "$sqlServer.database.windows.net"
sqlcmd -S $sql -d FamilyVault -U $sqlAdmin -b -i "$root\deploy\env1\sql\01-users-azure-sql.sql" `
  -v AppPassword="$appPw" MigratorPassword="$migratorPw"
```

Expect exactly `db_datareader`, `db_datawriter` and `EXECUTE`. Store both passwords in a password manager now.

**Apply the migrations** with the migrator user:

```powershell
Set-Location "$root\VanaCosmin.Family"
dotnet ef database update -p VanaCosmin.Family.Persistence -s VanaCosmin.Family.Api `
  --connection "Server=tcp:$sql,1433;Database=FamilyVault;User ID=familyvault_migrator;Password=$migratorPw;Encrypt=True;Connect Timeout=90"
```

**Encryption and backups.** Azure encrypts the database and its backups by default, so skip `02-enable-tde.sql` and
`03-backup.sql`. Point-in-time restore goes back **7 days** at most on both options, not the 35 days of the general
guide. Deleted data leaves the backups sooner, but a problem noticed after a week can't be undone: tell the family.
The step about re-deleting accounts after a restore still applies.

## Step 3. API on Azure App Service

```powershell
az group create -n $rg -l $location
az appservice plan create -g $rg -n $plan -l $location --is-linux --sku F1
az webapp list-runtimes --os linux        # confirm the .NET 10 name used below
az webapp create -g $rg -p $plan -n $api --runtime "DOTNETCORE:10.0" --https-only true
az webapp config set -g $rg -n $api --startup-file "dotnet VanaCosmin.Family.Api.dll" --min-tls-version 1.2 --ftps-state Disabled
$apiHost = az webapp show -g $rg -n $api --query defaultHostName -o tsv; $apiHost
```

If F1 isn't available in that region, use a nearby one.

**Let the API reach the database.** This allows only the app's outbound addresses, and only to this database, so the
existing server's firewall and other databases stay as they are:

```powershell
$ips = (az webapp show -g $rg -n $api --query possibleOutboundIpAddresses -o tsv) -split ','
$rules = ($ips | ForEach-Object { "EXEC sp_set_database_firewall_rule N'familypass-$_', '$_', '$_';" }) -join ' '
sqlcmd -S $sql -d FamilyVault -U $sqlAdmin -b -Q $rules
```

Other Azure customers share these addresses, so the password still matters. Run it again after changing the plan's tier.

**Settings.** Copy `app-settings.example.json` to `app-settings.local.json` (git-ignored) and fill in every `REPLACE`:

| Setting | Value |
|---|---|
| `AllowedHosts` | `$apiHost`, **not** familypass.vanacosmin.ro: the Worker calls the API by its Azure name |
| Connection string | The server name and `$appPw` (the application user, never the migrator) |
| `JwtConfig__Secret` | A new `New-Secret` value |
| `EmailConfig__*` | From step 4 |

```powershell
az webapp config appsettings set -g $rg -n $api --settings "@$root\deploy\env1\app-settings.local.json" -o none
```

Then delete the local file. Two values differ from the general guide on purpose:
- `JwtConfig__RefreshCookiePath` is `/api/auth`, so the Worker doesn't have to rewrite cookies as nginx does;
- `LoggingConfig__WriteToDatabase` is `false`: logging to the database would need more rights and use up its free
  allowance. Read logs with `az webapp log tail` instead.

Don't set `ASPNETCORE_URLS`; App Service chooses the port.

**Deploy:**

```powershell
Set-Location $root
$out = "$env:TEMP\familypass-api"
Remove-Item $out, "$out.zip" -Recurse -Force -ErrorAction SilentlyContinue
dotnet publish VanaCosmin.Family/VanaCosmin.Family.Api -c Release -o $out
# Not Compress-Archive: Windows PowerShell writes paths that break on Linux.
& "$env:SystemRoot\System32\tar.exe" -a -c -f "$out.zip" -C $out .
az webapp deploy -g $rg -n $api --type zip --src-path "$out.zip"
curl.exe -i "https://$apiHost/health"
```

Expect `Healthy`; the first try may take a minute or two. If the API doesn't start, turn on logs with
`az webapp log config -g $rg -n $api --docker-container-logging filesystem`, then `az webapp log tail -g $rg -n $api`.
A refused setting is named in the error.

## Step 4. Email

In Brevo, add `vanacosmin.ro` as a sending domain. Brevo shows the DNS records to create; add them in Cloudflare under
**DNS > Records**, copying Brevo's exact values:

| Type | Name | Proxy |
|---|---|---|
| TXT | `@` (the `brevo-code:…` value) | – |
| CNAME ×2, or one TXT | DKIM names given by Brevo (`…_domainkey`) | **DNS only** (grey cloud) |
| TXT | `_dmarc` | – |

If the domain already has a `_dmarc` record, keep that one: there must be only one. Then create an SMTP key and put the
login and key in the settings. If Brevo restricts SMTP to known IPs, add the app's outbound addresses (`$ips`).

## Step 5. Cloudflare Worker (web app and routing)

1. In **DNS > Records**, delete any existing record for `familypass`. **Don't create one**: deploying the Worker adds
   the DNS record and the certificate. A leftover CNAME makes the deployment fail.
2. In `cloudflare/wrangler.jsonc`, set `API_ORIGIN` to `https://<apiHost>`.
3. Build and deploy:

```powershell
Set-Location "$root\VanaCosmin.Family.FE"
npm ci
npm run build
Copy-Item "$root\deploy\env1\cloudflare\_headers" dist\ -Force

Set-Location "$root\deploy\env1\cloudflare"
npx wrangler@4 login
npx wrangler@4 deploy
```

After step 1's code change, also set the shared key, with the same value in the API's new setting:
`npx wrangler@4 secret put EDGE_KEY`.

## Step 6. Cloudflare dashboard, zone vanacosmin.ro

Use rules limited to `familypass.vanacosmin.ro`, so your other sites don't change.

| Where | Setting |
|---|---|
| **Rules > Redirect Rules** | If the full URI matches `http://familypass.vanacosmin.ro/*`, redirect (301) to the same path on `https://`, keeping the query string. Or turn on **Always Use HTTPS**, if every site in the zone supports it |
| **Rules > Configuration Rules** | For host `familypass.vanacosmin.ro`: turn **off** Rocket Loader, Email Obfuscation, Zaraz and Web Analytics (RUM) |
| **Security > Bots** | Keep Bot Fight Mode **off**. It covers the whole zone, can inject scripts and can block API calls |
| **Caching** | No "Cache Everything" rule may match this host: API responses must never be cached |
| **SSL/TLS > Edge Certificates** | Minimum TLS version 1.2 |
| **DNS**, only if CAA records exist | They must allow Cloudflare's certificate authorities |

The features to turn off add scripts or change the HTML. The CSP blocks third-party scripts, and SECURITY-GUIDE.md 8.2 forbids
them. The **SSL/TLS mode** (Flexible, Full…) doesn't affect this site: the Worker always calls the API over HTTPS.

## Step 7. Check it

- [ ] `curl.exe -i https://familypass.vanacosmin.ro/api/health` returns `Healthy`.
- [ ] `curl.exe -I https://familypass.vanacosmin.ro/` shows every header in `cloudflare/_headers`.
- [ ] In a browser, open a deep link such as `/login` and reload. The page's response also has the CSP, and the console
      shows no violations. (Cloudflare doesn't document the headers for this case, so do check.)
- [ ] `curl.exe -I https://familypass.vanacosmin.ro/assets/nope.js` returns 404.
- [ ] `http://familypass.vanacosmin.ro` redirects to `https://`.
- [ ] Register with a test account: the email arrives, and its link opens familypass.vanacosmin.ro.
- [ ] Sign in, create a vault and an item, then reload: you are still signed in. The `fv_refresh` cookie has path
      `/api/auth`, `Secure`, `HttpOnly` and `SameSite=Strict`.
- [ ] After step 1: the audit log shows your real IP, and `https://<apiHost>/health` without the key is refused.
- [ ] Leave it for 30 minutes and open it again: see how the cold start feels, and decide on B1 or Basic.
- [ ] After a normal day, check the CPU quota in the Azure portal (App Service > **Quotas**).
- [ ] The release checks in the [general guide](../README.md#6-release-checks).

## Later releases

1. Run the release checks.
2. If there are new migrations, apply them with the migrator user (step 2). Do this first, and check they still work
   with the API version that is running.
3. Deploy the API (step 3, "Deploy"), then the web app (step 5, build and deploy).

**Going back:** `npx wrangler@4 rollback` for the web app; redeploy the previous zip for the API, so keep a copy of each
release. Migrations aren't rolled back: restore to a **new** database from before the change, then switch to it.

## Upgrading

| Problem | Change |
|---|---|
| Slow first visit, or CPU quota used up | `az appservice plan update -g $rg -n $plan --sku B1`, then `az webapp config set -g $rg -n $api --always-on true`, and redo the firewall rules (step 3) |
| Database slow to wake, or its allowance used up | Always On keeps more of the free allowance in use; move to Basic if it runs out |

## Sources

- [App Service limits](https://learn.microsoft.com/en-us/azure/azure-resource-manager/management/azure-subscription-service-limits) and [custom domains](https://learn.microsoft.com/en-us/azure/app-service/app-service-web-tutorial-custom-domain)
- [Azure SQL free offer](https://learn.microsoft.com/en-us/azure/azure-sql/database/free-offer) and [backups](https://learn.microsoft.com/en-us/azure/azure-sql/database/automated-backups-overview)
- [Static Web Apps plans](https://learn.microsoft.com/en-us/azure/static-web-apps/plans)
- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [static assets](https://developers.cloudflare.com/workers/static-assets/) and [custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
- [Brevo domain authentication](https://help.brevo.com/hc/en-us/articles/12163873383186)
