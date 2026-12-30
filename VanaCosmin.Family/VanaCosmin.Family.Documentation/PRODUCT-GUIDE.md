# FamilyPass – Product guide

How to use FamilyPass, feature by feature, and how each feature works behind the screen.

- **Readers:** the product owner, and security reviewers who are also developers.
- **"How to use"** sections describe what a person clicks and sees.
- **"How it works behind"** sections describe:
  - the keys and cryptography;
  - the API calls and the checks the server makes;
  - what is stored, and what the server can and cannot see.

[SECURITY-GUIDE.md](SECURITY-GUIDE.md) describes the security in detail. Section numbers like
(7.6) refer to it. Screen IDs like V3 name the app's screens; each section lists the ones it covers.

> FamilyPass must not hold real family data until an **independent cryptographic review** is done (SECURITY-GUIDE.md 10).

## Contents

1. [The product in five minutes](#the-product-in-five-minutes)
2. [Security model in one page](#security-model-in-one-page)
3. [Common tasks and where they are described](#common-tasks-and-where-they-are-described)
4. [Feature by feature](#feature-by-feature)
5. [Findings for reviewers](#findings-for-reviewers)
6. [Glossary](#glossary)

## The product in five minutes

**Two passwords.** Every person has:

| | Login password | Master password |
|---|---|---|
| Used for | Signing in: proving who you are to the server | Unlocking: decrypting your vaults on your device |
| Known to the server | Only as an Argon2id hash | **Never.** It never leaves the browser |
| If you forget it | Reset it by email | **Everything in your vaults is lost.** Nobody can recover it, by design |
| Required strength | At least 12 characters, not in a known data breach | A passphrase of 14+ characters or 4+ words, rated strong enough, different from the login password |

**Signed in and unlocked.** After sign-in the app is *locked*: the server will hand over encrypted data, but nothing
can be read. Typing the master password *unlocks* it on this device. The app locks again:
- when you press Lock;
- after the auto-lock time (15 minutes by default);
- on every full page reload, because keys live only in memory.

**Vaults** hold the entries. Each vault has its own key, and the vault is the **only sharing boundary**.

| Vault | Owner | Who can be in it |
|---|---|---|
| **My vault** (personal) | You | Only you. Created at registration, can't be shared |
| **Shared vault** | You | You plus people you invite (they don't need to be in a family) |
| **Family vault** | A family | Family members that the vault's managers add |

Each vault member has a **permission**:
- **View:** read the vault.
- **Edit:** also add, change and delete items and folders.
- **Manage:** also invite, remove, change permissions, move items out, rename or delete the vault, and rotate its key.

Access can **expire** on a set date.

**Families** are an administrative group (a household, close friends). They have **no key**. Roles:
- **Owner:** exactly one per family.
- **Admin:** invites people and creates family vaults.
- **Member.**

A family role never grants access to a vault. Only membership of that vault does.

**Items** are the entries: logins, secure notes, cards, identities, Wi-Fi and so on. An item can live in a
**folder**, which is only for tidiness and is not a security boundary. It can be a **favorite** (personal to you), and
it keeps the **last 10 revisions**. A deleted item goes to the **trash**. It can be restored for 30 days, after which
it is deleted for good.

**Sharing an entry** means moving it into a shared or family vault. **Stopping sharing** means moving it back. There
are no per-entry permissions; different audiences get different vaults.

## Security model in one page

**Zero knowledge.** All encryption and decryption happens in the browser, in one module (`VanaCosmin.Family.FE/src/crypto`,
libsodium). The server stores and checks ciphertext, wrapped keys, public keys and metadata. It never receives the
master password or any key that decrypts data.

**Key hierarchy (SECURITY-GUIDE.md 4):**

```mermaid
flowchart TD
    MP["Master password (MP)<br/>only in the user's head"] -->|"Argon2id, 128 MiB, 4 iterations, random salt"| MK["Master key (MK)<br/>never stored, never sent"]
    MK -->|wraps| AK["Account key (AK)<br/>random 256-bit, the user's root key"]
    AK -->|wraps| PRIV["X25519 private key + Ed25519 signing seed"]
    AK -->|"derives (crypto_kdf)"| AUTHK["Auth key (AuthK)<br/>server keeps only SHA-256(AuthK)"]
    AK -->|"wraps the user's copy of"| VK["Vault key (VK)<br/>random, per vault, versioned"]
    PRIV -. "opens copies shared by others (sealed box)" .-> VK
    VK -->|wraps| IK["Item key (IK)<br/>random, per item"]
    VK -->|encrypts| META["Folder names, vault name and metadata, member roster"]
    IK -->|encrypts| PAYLOAD["Item contents and revisions"]
```

| Mechanism | What it gives |
|---|---|
| **XChaCha20-Poly1305** for every wrap and payload. Blob = version byte + 24-byte nonce + ciphertext + tag (5.2) | Confidentiality and integrity. The server can't change any value without detection |
| **Associated data (AAD)** naming each value's place, e.g. `fam/v1/item/{itemId}/{revision}` (5.3) | A ciphertext can't be moved to another item, vault, revision or key version without failing to decrypt |
| **Padding** to 256-byte blocks before encryption (5.4) | Hides exact lengths, e.g. of passwords |
| **Argon2id in a Web Worker**. The client uses only its built-in parameters and refuses out-of-range ones from the server (5.1) | A server can't weaken the master key derivation |
| **Auth key** (7.16): every state-changing request carries `X-Auth-Key`, which the server checks against its hash | A stolen *login* password lets an attacker read ciphertext, but not change or delete anything |
| **X25519 sealed boxes** to hand a vault key to another person, plus **Ed25519 signed grants** and **fingerprints** (7.6) | The server can't slip its own key into a vault (key substitution) |
| **Encrypted roster**: each client compares the server's member list with the vault's encrypted member list (7.6) | The server can't silently add a member or raise a permission |
| **Key rotation** after anyone loses access (7.7) | A removed member can't read anything added later |
| **Step-up** (login password again) for the most dangerous actions (8.1) | A borrowed unlocked session isn't enough to take over the account |

**What the server (or anyone with the database) sees:**
- email addresses and display names;
- family names (plaintext by decision, 10);
- who shares with whom, with which permission and until when;
- item counts, padded sizes and timestamps;
- the audit log (who did what and when; IP addresses and devices of the last 90 days).

**What it can't see:** titles, usernames, passwords, URLs, notes, folder names, vault names, or any key that decrypts them.

**Known limits**, detailed in SECURITY-GUIDE.md 1 and 2:
- a compromised web app or npm package can read what it decrypts;
- a malicious server can delete data, or withhold it;
- a removed member remembers what they saw;
- a lost master password means lost data.

## Common tasks and where they are described

| I want to… | Sections |
|---|---|
| Create an account and start | [registration](#registration-with-key-bundle), [email confirmation](#email-confirmation), [sign in and unlock](#sign-in-and-unlock) |
| Keep my session safe | [lock and auto-lock](#lock-and-auto-lock), [devices and sessions](#devices-and-sessions), [step-up](#step-up-authentication) |
| Store and find passwords | [list, search and details](#items-list-search-and-details), [create and edit](#create-and-edit-items), [password generator](#password-generator), [folders](#folders), [favorites](#favorites) |
| Undo a change or a deletion | [item history](#item-history), [trash](#trash-and-purge), [empty trash](#trash-empty-trash-and-trash-count), [who deleted it](#trash-who-deleted-an-item) |
| Share with one person | [fingerprints](#public-keys-fingerprints-and-pinned-contacts), [shared vaults](#shared-vaults-create-list-and-open), [invite/accept/confirm](#invite-accept-and-confirm-vault-members), [share (move) and copy](#share-move-and-copy-items) |
| Organize the family | [families](#families-create-and-list), [family invitations](#family-invitations), [roles and ownership](#family-members-roles-and-ownership), [family vaults](#family-vaults), [family settings](#family-settings-leave-and-delete) |
| Control who has access | [permissions and expiry](#vault-permissions-and-access-expiry), [remove member, leave and key rotation](#remove-member-leave-vault-and-key-rotation) |
| See what happened | [security and family activity](#security-activity-and-family-activity) |
| Change my passwords or keys | [login password](#login-password-reuse-change-and-reset), [master password](#change-master-password-and-kdf-upgrade), [account key rotation](#encryption-keys-and-full-account-key-rotation), [email change](#settings-and-account-email-change) |
| Take my data out, or leave | [export](#export), [delete account](#delete-account) |
| Know what is stored about me, and what I agree to | [privacy policy and terms of use](#privacy-policy-and-terms-of-use) |
| Delete someone's account as the administrator | [administration](#administration) |
| Run it for real | [release hardening](#release-hardening-and-run-guide), [end-to-end tests](#end-to-end-smoke-tests) |

## Feature by feature

The sections up to *App shell, navigation and shared UI components*, and *Auth key enforcement*, build the foundations; they have little or no UI but explain guarantees every later feature
relies on.

### Back-end unit test project
*Screens: none · SECURITY-GUIDE.md: none*

#### How to use
Nothing to do as a user. This only adds developer tooling; nothing changes in the app.

#### How it works behind
- **Project:** `VanaCosmin.Family.UnitTests` (MSTest 4, NSubstitute, MockQueryable, EF Core SQLite), next to the architecture tests in `VanaCosmin.Family.slnx`.
- **Helpers** (`TestHelpers/`): `DbContextMockBuilder` (mocked `IApplicationDbContext` with async `DbSet`s), `SqliteDbContextFactory` (in-memory SQLite with the full EF model), `TestCurrentUser`, `CryptoBlobFactory` (random blobs in the 5.2 shape: `0x01` + 24-byte nonce + ciphertext + 16-byte tag).
- **Why SQLite:** behaviour that depends on a real database (unique indexes, transactions, foreign keys, concurrency) is tested against SQLite, not mocks. The schema is created from the EF model (`EnsureCreated`), not from the SQL Server migrations, which SQLite can't run.
- **Relevance for a reviewer:** later security checks (auth-key coverage, audit-detail naming guard, rate limits, headers) are pinned by tests in this project, so a regression fails the build.

### Front-end test infrastructure
*Screens: none · SECURITY-GUIDE.md: 8.2*

#### How to use
Nothing to do as a user. This only adds developer tooling.

#### How it works behind
- **Tooling:** Vitest with coverage (`@vitest/coverage-v8`; 70 % line threshold on `src/crypto`, `src/features`, `src/hooks`), MSW request handlers split per API area (`src/test/handlers/`), and `renderWithProviders` (store, router, theme, i18n) for component tests.
- **Storage guard (8.2):** the client must never persist secrets in the browser. Two checks enforce it:
  - an ESLint rule bans `localStorage`, `sessionStorage` and `indexedDB` in `src/` (tests excepted);
  - a source-scan test fails if any of them appears.
  The one existing violation (the old access token in `sessionStorage`) was allow-listed until the in-memory access tokens removed it. The allow-list now has one entry: the version number of the contacts document (`seenContacts.ts`), which isn't secret.
- **Crypto fixtures:** tests use a low-cost Argon2id override (a test-only module mock, never production config) and deterministic keys, so they don't spend real KDF time.
- **Test split:** fast unit tests run in plain Node. Browser tests (Chromium through Playwright) are kept but only run on request.

### Remove template example code
*Screens: none · SECURITY-GUIDE.md: none*

#### How to use
Nothing to do as a user. The demo pages of the original project template are gone.

#### How it works behind
- **API:** the template's example slice, its two controllers, entities and `DbSet`s were removed. Migration `RemoveTemplateExample` drops the four example tables. It was intended: there was no real data yet.
- **Front-end:** the example scenes, store slices, mocks and translations were removed. Routing moved to `AppRoutes.tsx`.
- **Why it matters for review:** less code means less attack surface. After this clean-up Swagger listed only the `/auth` endpoints, and every later endpoint was added on purpose.
- **Note:** calling the API over plain HTTP redirects to HTTPS, and clients drop the `Authorization` header on that redirect. Use the HTTPS URL.

### Secrets, CORS and Identity hardening
*Screens: none · SECURITY-GUIDE.md: 7.11, 8.1, 9, 10*

#### How to use
Nothing to do as a user. What you notice:
1. The **login password** needs at least 12 characters. Letters, digits or symbols are not required.
2. A password found in a known data breach is refused, with a message on the field.
3. After 5 wrong login passwords the account is locked for 15 minutes.
4. You can't sign in until your email address is confirmed (see *Email confirmation*).

#### How it works behind
- **Login password hashing:** an Argon2id `IPasswordHasher` (Konscious library) replaces Identity's PBKDF2. Defaults are 64 MiB, 3 iterations, parallelism 1, a 16-byte salt and a 32-byte hash, compared with `FixedTimeEquals`. Startup refuses anything below 19 MiB or 2 iterations. Hashes use the PHC format `$argon2id$v=19$m=…,t=…,p=…$salt$hash`, so the cost can be raised later. A hash with a lower cost, or an old PBKDF2 hash, returns `SuccessRehashNeeded` and is re-hashed at the next correct login. At most 4 hashes run at once (`MaxConcurrentHashes`), which caps server memory during a burst of logins; 20 more requests wait in a queue.
- **Why Argon2id on the server:** users sometimes reuse the master password as the login password. A cheap PBKDF2 hash would then be an easier offline target than `EncryptedAccountKey`.
- **Breached passwords:** `PwnedPasswordValidator` calls the HIBP range API. Only the first 5 hex characters of the SHA-1 are sent, with `Add-Padding: true`. If HIBP can't be reached, the check fails open and logs a warning. `BreachedPasswordConfig:Enabled` can turn it off for offline development.
- **Identity policy** (`IdentityPolicy`): minimum length 12, no composition rules, lockout after 5 failures for 15 minutes, unique email, confirmed email required.
- **Secrets:** the JWT signing secret is no longer in `appsettings*.json`. It comes from user-secrets locally, and from environment variables or Key Vault elsewhere. Startup fails if it is missing or too short.
- **CORS:** `allowedOrigins` must list exact origins. `*`, paths and non-HTTP(S) values fail startup. The default is empty.
- **Development shortcut:** `RegistrationConfig:AutoConfirmEmail` skips email confirmation. It is off by default, and startup fails if it is on outside Development or Testing.

### Email and audit log infrastructure
*Screens: none · SECURITY-GUIDE.md: 6.2 (AuditLogs), 8.1*

#### How to use
Nothing to do as a user. This is the plumbing. Later features use it to email you about security events (new sign-in, password changes, a session token reused, and so on) and to record them in your activity log.

#### How it works behind
- **Email:**
  - Handlers queue messages with `IEmailService.Enqueue`. `CommandEmailDispatchBehavior` releases the queue only after the handler has returned, that is after `SaveChangesAsync`. If the handler throws, nothing is sent. A handler that undoes its change without throwing calls `DiscardQueued`.
  - Released messages go to `BackgroundEmailOutbox`, an in-memory queue that one background service sends from. The request doesn't wait for SMTP, so the response time doesn't show whether an email was sent (for example by forgot-password, which emails only existing accounts). On shutdown the outbox gets 10 seconds to send what is still waiting.
  - A failed send is logged with the subject only, never the body, and doesn't fail the request.
  - Transports: SMTP in production (Brevo, `smtp-relay.brevo.com:587` with STARTTLS; sender, user name and password are set by the operator), and a pickup folder of `.eml` files in Development.
- **Templates:** `EmailTemplates` has one method per notification. Templates never contain secrets or tokens, only the one-time link a message exists to deliver. Values are HTML-encoded. `EmailTemplatesTests` enforces both rules.
- **Audit log (`AuditLogs` table):**
  - Columns: `Id, ActorUserId, Action, TargetType, TargetId, VaultId, DestinationVaultId, Timestamp, IpAddress, UserAgent, Details`.
  - `AuditService` fills `VaultId` from the target or the details. `DestinationVaultId` is set only for a moved item; `VaultId` is then the vault it left.
  - `Action` and `TargetType` are integer enums. `Details` is a small typed record stored as JSON (`nvarchar(4000)`).
  - Indexes on `(ActorUserId, Timestamp)`, `(TargetType, TargetId, Timestamp)`, `(VaultId, Timestamp)` and `(DestinationVaultId, Timestamp)`.
  - The IDs have no foreign keys, so entries survive the deletion of an account (7.15) or a vault.
- **No secrets in the audit log:** a reflection test fails if any details type has a property named like password, key, token, payload or ciphertext.
- **Atomic with the change:** `IAuditService.LogAsync` only adds the row. It is committed by the caller's `SaveChangesAsync`, together with the change it describes. IP address and user agent come from the current request.
- **Retention:** `MaintenanceHostedService` runs every `IMaintenanceJob` one minute after startup and then once a day. Three of them limit how long activity data is kept:
  - `AuditRequestInfoRetentionJob` removes IP address, user agent and device name from audit entries older than `AuditConfig:RequestInfoRetentionDays` (default 90), because they are personal data. The entry itself stays.
  - `AuditLogRetentionJob` deletes audit entries older than `AuditConfig:RetentionMonths` (default 12).
  - `LogRetentionJob` deletes rows of the technical `Logs` table older than `LoggingConfig:RetentionDays` (default 30), in batches. It does nothing if the table doesn't exist.

### Revocable refresh tokens and in-memory access tokens
*Screens: none · SECURITY-GUIDE.md: 6.2 (RefreshTokens), 7.11, 8.2, 9*

#### How to use
Nothing to do as a user. What you notice:
1. Your session renews silently in the background. The access token lasts 10 minutes.
2. Reloading the page keeps you signed in, but locked: you enter your master password again.
3. You stay signed in for up to 14 days of inactivity on a device. Each use extends this, but you sign in again after at most 90 days, even while you're using the app.
4. If someone replays a stolen, already-used session token, that whole session is signed out and you get an email.

#### How it works behind
- **Access token:**
  - An HMAC-SHA256 JWT valid for `JwtConfig:ExpiresIn` = 10 minutes. Startup only accepts 5–15. Clock skew is 30 s.
  - Claims: user ID, `sid` (the session ID) and the Identity security stamp.
  - The client keeps it in a module variable (`tokenStore.ts`), never in Redux or browser storage.
- **Refresh token:**
  - 32 random bytes, sent as base64url in the `fv_refresh` cookie: `HttpOnly; Secure; SameSite=Strict; Path=/auth`.
  - Only SHA-256 of the token is stored, in `RefreshTokens.TokenHash` (`binary(32)`, unique index). The table also holds `UserId`, `SessionId`, `DeviceName`, `UserAgent`, `IpAddress`, `DeviceHash`, `SecurityStamp`, `SessionStartedAt`, `CreatedAt`, `LastUsedAt`, `ExpiresAt`, `RevokedAt` and `ReplacedByTokenHash`.
- **`POST /auth/refresh`:**
  - Rotates on every use: a new token is issued for 14 days and the old one gets `ReplacedByTokenHash`. No token outlives `SessionStartedAt` + `JwtConfig:MaximumSessionDays` (90), so the session ends then.
  - It refuses tokens that are revoked, expired, or whose stored security stamp no longer matches the user's. A stamp mismatch also ends the session.
  - `ReplacedByTokenHash` and `RevokedAt` are concurrency tokens, so two parallel refreshes can't fork the chain, and a refresh that runs during a sign-out can't keep the session alive. The loser gets 409.
- **Reuse detection:**
  - A replaced token presented again more than 10 s after its rotation (`ConcurrentRefreshGraceSeconds`) revokes every token of that session and forgets its device, so the next sign-in there is announced.
  - That writes the audit entry `RefreshTokenReuseDetected` and emails the user.
  - Within the 10 s grace window the answer is 409 and nothing is revoked. This is deliberate: it handles two tabs or a reload refreshing at the same time.
- **`POST /auth/logout`:** ends the whole session, also when the cookie holds a token that was already replaced. It clears the cookie, audits `SignedOut` and always answers 204.
- **CSRF defence:** refresh and logout are the only cookie-authenticated endpoints. They require `X-Requested-With: XMLHttpRequest` (400 without it), in addition to `SameSite=Strict`.
- **Client:**
  - On a 401, the client refreshes once and retries. Concurrent 401s share a single refresh. After a 409 it retries the refresh once.
  - If the refresh fails, the client signs out and locks the key ring.
  - Only `/auth/*` calls send cookies (`credentials: 'include'`).
- **Clean-up:** `RefreshTokenCleanupJob` deletes tokens that expired or were revoked more than 30 days ago.
- **Added later:** an access token whose session no longer has an active refresh token is refused (`SessionValidator`, cached for up to 1 minute).
- **Hosting requirement:** the API must be served same-site with the front-end, or the `SameSite=Strict` cookie is never sent. In development, Vite proxies `/api` and rewrites the cookie path to `/api/auth`.

### Security headers, CSP, rate limiting and log redaction
*Screens: none · SECURITY-GUIDE.md: 8.1, 8.2, 9*

#### How to use
Nothing to do as a user. What you notice:
1. Too many sign-in attempts in a short time show "Too many attempts. Wait a minute and try again." (HTTP 429).
2. On a server error, the message includes a "Reference:" code that support can look up in the logs.

#### How it works behind
- **API headers** (`SecurityHeadersMiddleware`, on every response):
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`.
  - A restrictive `Permissions-Policy` (camera, microphone, geolocation, payment, USB and others disabled).
  - A CSP that allows nothing, because the API serves no pages: `default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`. Swagger, which runs only in Development, is exempt.
  - `Cache-Control: no-store`, so no answer stays in the browser's cache.
  - HSTS (1 year, subdomains) outside Development.
- **Front-end CSP** (`src/security/csp.ts`):
  - Production uses the policy of SECURITY-GUIDE.md 8.2, which the hosting server must send.
  - The dev server adds only `'unsafe-inline'` scripts (React Refresh) and the HMR websocket.
  - Trusted Types work without a default policy. `trusted-types` allows only the policy `familypass-worker-url`. Two issues were fixed to make that possible: zod runs `jitless` (no `new Function`), and build assets are never inlined as `data:` URIs.
  - No CDN scripts or fonts are used.
- **Rate limits:** one global chained limiter, so no endpoint can be missed.
  - `auth` (credential endpoints under `/auth`): 10 per minute per IP (IPv6: per /64 network, `ClientNetwork`), plus 5 per minute per email. `AuthRequestBodyMiddleware` reads the email and refuses a body it can't read unambiguously: only `application/json` (415), at most 16 KiB, or 192 KiB for registration (413), no duplicate fields and an email in printable ASCII (400).
  - `default` (everything else): 300 per minute per user, or per IP when anonymous.
  - `lookup`: 10 per minute per user, opt-in for user lookup by email.
  - Password hashing: requests to actions marked `[HashesPassword]` wait for one of 4 slots, at most 20 at a time (`PasswordHashingQueueMiddleware`, `PasswordHashingConfig`). `HashesPasswordCoverageTests` pins the list.
  - Emails: `CommandEmailLimitBehavior` limits commands marked `[SendsEmail]` per user and hour (`EmailLimitsConfig`: 5 email changes, 30 invitations, 60 of each other action). Once the server sent 200 emails in a day, invitations and email changes get 429 until midnight UTC. This is logged as an error and emailed to `AlertAddress`, if set. The counters are rows in `EmailCounters`, so they survive a restart; `EmailCounterCleanupJob` deletes ended ones daily. `SendsEmailCoverageTests` finds commands without the marker.
  - A rejected request gets 429 with `Retry-After`.
  - Deviation: `/auth/refresh` and `/auth/logout` use `default`. Page reloads otherwise exhausted the credential limit, and a 429 on logout would leave the session valid.
- **Log redaction:**
  - Request logging keeps only an allow-list of headers (`Accept`, `Content-Type`, `Content-Length`, `User-Agent`, `Origin`, `X-Correlation-Id`, `X-Requested-With`). It never logs bodies or query strings.
  - `SensitiveDataRedactionEnricher` replaces any log property named like authorization, cookie, auth key, password, token, secret, API key, ciphertext or payload with `[REDACTED]`.
  - EF's `EnableSensitiveDataLogging` is possible only in Development, and it is off by default.
- **Correlation ID:** an incoming `X-Correlation-Id` matching `[A-Za-z0-9._-]{1,64}` is kept; otherwise one is generated. It is returned as a header, logged as `CorrelationId`, and quoted in generic 500 messages.
- **Request size:** 256 KiB by default. An endpoint can raise it with `[RequestSizeLimit]`.
- **Large requests:** a request that may be larger than 1 MiB (`Content-Length`, or the endpoint's limit if there is none) is large. In practice these are the key rotations.
  - The rate limiter lets one per user and 2 in total run at the same time. 10 more wait, the rest get 429.
  - `LargeRequestMiddleware` sends `CheckAuthKeyCommand` through the command pipeline before the body is read. A missing or wrong key gets the usual 403, audit entry and email.
  - After 5 minutes the connection is cut off. All four values are in `RequestLimitsConfig`.
- **Supply chain:**
  - `package.json` names exact versions (`save-exact`), and `.npmrc` has `min-release-age=6`, so npm won't install packages published less than 6 days ago.
  - NuGet versions are in `Directory.Packages.props`, and each project has a `packages.lock.json` with the version and hash of every package, also the indirect ones. With `CI=true` a restore fails if a lock file doesn't match.

### Front-end crypto module
*Screens: none · SECURITY-GUIDE.md: 4, 5, 7.3, 7.16, 8.2*

#### How to use
Nothing to do as a user. This is the encryption library that every later feature uses. Everything runs in your browser.

#### How it works behind
- **One library, one folder:** all crypto is in `src/crypto/`, on `libsodium-wrappers-sumo` 0.8.4 (pinned). Lint rules forbid importing libsodium anywhere else and ban `Math.random` in `src/`. Constants are built in and never taken from the server.
- **KDF (MP → MK):**
  - Argon2id (`crypto_pwhash`, `ALG_ARGON2ID13`), 32-byte output.
  - Defaults for new wraps: 128 MiB, 4 iterations. Parallelism is always 1.
  - Accepted range: 19–512 MiB and 2–10 iterations. `assertKdfParamsInRange` refuses values outside it, which could mean a downgrade or a denial-of-service attempt.
  - The password is NFKC-normalized and UTF-8 encoded. Argon2id runs in a Web Worker, so the page stays responsive.
- **Encryption (AEAD):**
  - XChaCha20-Poly1305 with a random 24-byte nonce.
  - Blob format: `[0x01][nonce 24][ciphertext‖tag 16]`.
  - The associated data (AAD) is the version byte followed by a context string, for example `fam/v1/ak/{userId}/{akVersion}/mp` or `fam/v1/ik/{vaultId}/{itemId}/{vkVersion}`. One builder per 5.3 row; GUIDs are lower-cased and validated.
  - A ciphertext moved to another row therefore fails to decrypt.
  - A wrapped 32-byte key is exactly 73 bytes.
- **Padding:** every JSON plaintext is padded to a multiple of 256 bytes (`sodium_pad`), so the ciphertext size doesn't reveal the length of a password or note.
- **Keys:**
  - AK, VK and IK are 32 random bytes.
  - X25519 key pair for receiving keys; Ed25519 key pair from a 32-byte seed for signing.
  - AuthK = `crypto_kdf_derive_from_key(32, 1, "fam_auth", AK)`. It is sent as the `X-Auth-Key` header.
- **Sealed vault keys:**
  - A VK for another user is sealed to their X25519 public key with `crypto_box_seal`.
  - The plaintext is vaultId (16 bytes, RFC 4122 order) ‖ key version (4 bytes, big-endian) ‖ VK, 100 bytes once sealed.
  - After opening, the client checks that the vault ID and version match.
- **Signatures and fingerprints:**
  - Ed25519 over domain-separated strings (`fam/v1/sig/keys/...`, `fam/v1/sig/grant/...`).
  - Fingerprint = BLAKE2b-256 of `fam/v1/fp/{userId}/{hex(encPub)}/{hex(sigPub)}`. It is shown as 8 groups of 5 digits: each 4-byte big-endian chunk mod 100000.
- **Key ring** (`keyRing.ts`):
  - A module-level object, not Redux. It holds AK, the private keys and the vault and item keys.
  - Components get operations (encrypt, decrypt, sign), never raw keys.
  - `lock()` zeroes every buffer with `sodium.memzero` and emits a `locked` event.
- **Back-end helpers** (`Common/Crypto`): blob shape checks (version byte, 73-byte wrapped keys, 100-byte sealed keys, maximum payload size), Ed25519 verification (`NSec.Cryptography`) and RFC 4122 GUID bytes. Shared test vectors prove the front-end and back-end agree. The server never decrypts.

### App shell, navigation and shared UI components
*Screens: navigation model (no screen ID) · SECURITY-GUIDE.md: 7.2, 8.2*

#### How to use
1. Open the app. A short loading state appears while the encryption module starts.
   - If your browser can't load it, you see **"FamilyPass can't start"** with a **Reload** button. The app never runs without encryption.
2. Once unlocked, use the main navigation:
   - **Phone:** a bottom bar with **Items**, **Vaults**, **Families** and **Settings**.
   - **Tablet:** a narrow rail.
   - **Desktop:** a side drawer, which also has **Generator** and a lock section.
3. **Lock now** is available from every unlocked screen. It closes your vault, also in every other tab where the app is open; you then unlock with your master password.
4. If you open a page while locked, you go to the unlock screen first and come back to that page afterwards. If you open it while signed out, you go to sign-in first.

#### How it works behind
- **Three route guards:**
  - `PublicRoute` (signed out: sign-in, register, password reset…). A few pages, such as the email-confirmation link, also work when signed in.
  - `SignedInRoute` (signed in, may be locked): `/unlock`, `/unlock/change-login-password`.
  - `UnlockedRoute` (signed in and the key ring unlocked): everything else.
- **"Signed in" and "unlocked" are separate states.** Signed in means a valid session (access token in memory, refresh cookie). Unlocked means the key ring holds AK and the vault keys.
- **Locking:** the guards listen to `keyRing.onLocked` and `onUnlocked`, so a lock immediately moves you to `/unlock`. Ending the session (sign out or an expired session) also locks the key ring, so a signed-out tab never keeps keys (7.3).
- **Other tabs** (`security/otherTabs.ts`): `lockAllTabs()` and `endSession()` post `locked` or `signedOut` to a `BroadcastChannel`; `followOtherTabs` (started in `main.tsx`) locks or signs out this tab when it hears one. An idle auto-lock, an expired session and a refused auth key aren't posted: every tab notices those itself.
- **No open redirect:** the `returnTo` parameter is checked by `safeReturnTo`. Only same-origin paths are accepted.
- **Start-up gate:** `main.tsx` waits for `initSodium()` before rendering. A failure shows the blocking error page.
- **CSP and Trusted Types for the KDF worker:** the worker URL goes through a named Trusted Types policy (`familypass-worker-url`), which only accepts the page's own origin. There is no `default` policy. Libsodium's WASM runs under `'wasm-unsafe-eval'`. A build check and a production-CSP test confirm the worker and WASM work under the real policy.
- **Components:** `SecretText` masks secrets with a fixed 12 dots, so the mask doesn't reveal the length. Secrets and fingerprints use a monospace font.

### Registration with key bundle
*Screens: A2, A3 · SECURITY-GUIDE.md: 3.2, 4, 5.1, 5.3, 5.5, 5.6, 6.2, 7.1, 7.13*

#### How to use
1. On the sign-in page, click **Create an account**.
2. **Create your account** (step 1 of 2):
   - Enter your **Email**, **Login password** and **Confirm login password**. The login password needs at least 12 characters.
   - Tick the box that you agree to the **Terms of use** and have read the **Privacy policy**, then click **Continue**. Both links open in a new tab, so what you typed stays. See [Privacy policy and terms of use](#privacy-policy-and-terms-of-use).
3. **Create your master password** (step 2 of 2):
   - Enter **Master password** and **Confirm master password**.
   - A checklist must turn green:
     - at least 14 characters or 4 words;
     - strength "Good" or "Strong". If the password is too easy to guess, the app says why (common words, a name, a year);
     - different from your login password, also ignoring letter case and trailing digits or symbols;
     - both entries match.
4. Tick: "I understand that a forgotten master password cannot be recovered by anyone…".
5. Click **Create account**. "Creating your keys…" shows for a few seconds.
6. If the server refuses your login password (for example, it was found in a breach), you are sent back to step 1 with the error on the field.
7. Next you see "Check your inbox".

#### How it works behind
- **On your device (7.1):**
  - Generates the user ID, the personal vault ID, a 16-byte salt, AK, an X25519 key pair, an Ed25519 seed and key pair, and the VK.
  - Derives MK = Argon2id(MP, salt) with the built-in 128 MiB / 4 iterations, never with server-supplied values.
  - Encrypts:
    - AK under MK (`fam/v1/ak/{userId}/1/mp`);
    - both private keys under AK (`fam/v1/sk/{userId}/enc|sig/1`);
    - VK under AK (`fam/v1/vk/{vaultId}/1/{userId}`);
    - the padded metadata `{name: "My vault", colour, type: "personal", owner}`;
    - the roster with you as `manage` and your fingerprint;
    - an empty contacts document, version 1 (`fam/v1/contacts/{userId}/1`).
  - Signs `fam/v1/sig/keys/{userId}/1/{hex(encPub)}/{hex(sigPub)}`.
  - Derives AuthK.
  - The strength meter (zxcvbn-ts, English and Romanian word lists) is lazy-loaded. "Good" starts at an estimated 10^13 guesses, "Strong" at 10^16. The app explains and advises, but never proposes a password. Only Argon2id runs in the worker; the other steps are fast.
- **One request:** `POST /auth/register` with `{ email, loginPassword, authKey, keyBundle }`. It never contains the master password, MK or AK. Auth-key exempt.
- **Server checks:**
  - Email; login password (policy plus breach check).
  - AuthK is 32 bytes. Salt is 16 bytes. KDF memory is a whole number of MiB in 19–512 MiB; iterations are 2–10.
  - Wrapped keys are 73 bytes; public keys 32 bytes; the signature 64 bytes. Metadata is at most 4 KiB. The contacts document is required.
  - The Ed25519 self-signature is verified.
  - `EncryptedAccountKey` is encrypted once more with the server key before it is stored (SECURITY-GUIDE.md 5.7).
  - The client-chosen user and vault IDs must not exist yet.
- **Stored, in one transaction:**
  - The Identity user (unconfirmed) and `UserKeys`, with `AccountKeyAuthHash` = SHA-256(AuthK) and account key and master password versions 1.
  - A `Personal` vault: roster version 1, key version 1, check constraint `CK_Vaults_ExactlyOneOwner`, filtered unique index for one personal vault per user.
  - Your `VaultMember` row: `Manage`, `Active`, `AccountKey` wrap.
  - The audit entry `UserRegistered`.
  - Any failure rolls everything back.
- **No account enumeration:** an email that already has a confirmed account gets the same 200 after the same password checks and the same Argon2id work. The real owner receives an "already registered" email instead. The IDs are checked before the email and stay reserved for that email for 5 days (`RegistrationIdReservations`), so trying them again shows nothing either. The reservations are in the database with a keyed hash of the email; `ReservedRegistrationIdCleanupJob` deletes ended ones daily.
- **Unconfirmed registration for the same email:** the new one replaces it in the same transaction. If the new one is refused, the old one stays.
- **Afterwards:** the confirmation email is sent. The client wipes all generated keys and shows A4. It doesn't try to sign in: the email isn't confirmed yet, and an email that already has an account gets the same 200, so a sign-in attempt would only fail. The first sign-in and unlock re-derive the keys from the master password. After any failure, keys are wiped too and a retry generates new ones.

### Email confirmation
*Screens: A4 · SECURITY-GUIDE.md: 7.6, 8.1, 9*

#### How to use
1. After registering you see **Check your inbox**: "We sent a confirmation link to … The link works for 24 hours."
2. Open the email and click the link. Enter the **login password** you chose when you registered (not the master password) and click **Confirm email**. The page shows **Email confirmed**. Click **Continue**: you go to your items if this browser is already signed in and unlocked, otherwise to sign-in.
3. Confirming a second time also shows success.
4. If the link is broken or expired you see **This link doesn't work**. Enter your email to get a new one. If no email arrives, register again.
   - Registered more than once? Only the latest registration counts, so use the link in the latest email.
   - Forgot the login password before confirming, or didn't register yourself? Click **Register again**: a new registration replaces the unconfirmed one.
   - An account that isn't confirmed within 3 days is deleted. You can then register again.
5. No email? Click **Resend confirmation email**. The button then waits 60 seconds ("You can resend the email in … seconds").
6. If you try to sign in before confirming, sign-in is refused. The page reminds you to confirm your email and offers the same resend button.

#### How it works behind
- **`POST /auth/confirm-email { userId, token, loginPassword }`:**
  - Checks the token first, then the lockout and the login password, so only someone with a valid link learns whether the password is right. A wrong password gets the error key `LoginPassword`, counts towards the lockout (`LockedOut`) and is audited as `SignInFailed`. The link stays usable.
  - Then uses Identity's `ConfirmEmailAsync`. The token is Identity's default data-protection token, valid for one day.
  - Answers 204 on success. An unknown user, a bad token or an expired token all get the same 400 message.
  - An account that is already confirmed answers 204 without checking the token or the password. Confirming changes the security stamp, so a used link would no longer verify.
  - Audits `EmailConfirmed`.
- **`POST /auth/confirm-email/resend { email }`:** always answers 202. It sends a new link only if the account exists and is unconfirmed, so it can't be used to discover accounts.
  - Rate limit: 1 request per email per 60 s (`RateLimitConfig:ConfirmationResendSeconds`), plus the `auth` limits per IP and per email. Faster calls get 429.
- **Clean-up:** `UnconfirmedAccountCleanupJob`, a daily `IMaintenanceJob`, deletes accounts that are still unconfirmed after 3 days, with their keys, personal vault and memberships. It uses `UnconfirmedAccountRemover`, like a registration that replaces an unconfirmed one. The removal only succeeds while the account is unconfirmed, and it removes IP address, browser, device name and email from the audit entries.
- **Auth key:** both endpoints are on the auth-key allow-list (`[AuthKeyExempt]`), pinned by `AuthKeyCoverageTests`.
- **The link:** built from `FrontendConfig` as `/confirm-email#userId=…&token=…`. The email contains only this one-time link.
- **Values after `#`:** the browser never sends that part to a server, so they don't appear in server logs or referrers. The page reads them, keeps them in memory (`security/linkValues.ts`) and removes them from the address. After a refresh they are gone and the page asks to open the link again. All emailed links work this way: email confirmation, password reset, email change and family invitation.
- **Sign-in:** an unconfirmed account is refused with the general sign-in message, also after the correct password. Naming the reason would show anyone who registers somebody's address whether it was free.
- **Development:** `AutoConfirmEmail` is off by default and allowed only in Development or Testing. Development writes emails to a pickup folder instead of sending them.

### Sign in and unlock
*Screens: A1, A5, A8 · SECURITY-GUIDE.md: 5.1, 7.2, 7.13, 8.1*

#### How to use
1. **Sign in** (`/login`):
   - Enter your **Email** and **Login password**, then click **Sign in**.
   - Possible errors:
     - "Wrong email or password, or too many attempts…" It is the same for a wrong password, a locked account and an unconfirmed email. Below it: "New account? Confirm your email first…" with a resend button.
     - "Too many attempts. Wait a minute and try again." (rate limited, or the server is busy with other sign-ins)
2. **Unlock** (`/unlock`):
   - Enter your **Master password** and click **Unlock**. You land on your items.
   - A wrong password shows "That master password is incorrect." After 5 wrong tries you must wait 2, 4, 8, 16, then 30 seconds between attempts.
3. If your master password equals your login password, or nearly does, you must change the login password first (A6).
4. Reloading the page keeps you signed in but locked. Only the master password is needed again.
5. From the unlock screen:
   - **Sign out** ends the session. Your vaults lock at once and the app's other tabs sign out too; an edit you hadn't saved there is lost. If the server doesn't confirm it, the sign-in screen says so and offers **Try again**.
   - **Forgot master password?** opens A8. It explains that the master password can't be recovered and what you can still do: sign in, let a manager remove you from shared vaults, or start over with a new account under a different email.
6. A sign-in from a browser the server doesn't know sends you an email. Another browser on the same computer, a private window, or a browser whose cookies were cleared counts as unknown. So does a device you signed out from another one, and every other device after you changed or reset your login password.

#### How it works behind
- **`POST /auth/login { email, password, deviceName }`** (auth-key exempt, `auth` rate limit):
  - The lockout check runs before the password check.
  - A wrong password counts toward lockout (5 failures, then 15 minutes) and writes `SignInFailed`, plus `AccountLockedOut` when the account locks.
  - On success: a new session ID, a refresh cookie, a 10-minute access token and the audit entry `SignedIn`.
  - Unknown emails write no audit row. An unknown email, a locked account, a wrong password and an unconfirmed email get the same answer, after the same Argon2id work (a dummy check for the first two), so neither the message nor the response time shows whether an account exists.
- **New device:**
  - A successful sign-in leaves 32 random bytes in the `fv_device` cookie (`HttpOnly; Secure; SameSite=Strict; Path=/auth`, 120 days, renewed at every sign-in). `RefreshTokens.DeviceHash` stores SHA-256 over those bytes and the user ID, so rows of people who share a browser can't be linked.
  - A device is known when one of your refresh tokens has its hash. The browser's name and version don't matter, and neither does what the client claims. The rows are deleted 30 days after the session ended, so a device that wasn't used for longer is new again.
  - Signing out keeps the device known. Ending the session from elsewhere forgets it (`KnownDevices`): **Sign out** of one device forgets that device. **Sign out all others**, a login password change and an account key rotation forget all others. A password reset forgets all.
  - A new device triggers `NewDeviceLogin` and a "new sign-in" email.
  - The very first sign-in after registration sends no email.
  - The client sends a label like "Firefox on Windows" as the device name. It is only shown, never used to recognize a device.
- **The client keeps the login password in memory** (a module variable, not Redux) until the first unlock, only for the reuse check.
- **Unlock (client only):**
  - Calls `GET /account/keys` (salt, KDF parameters, wrapped AK and private keys, public keys, self-signature) and `GET /vaults` (your memberships, with expired ones excluded by the server).
  - Refuses an algorithm other than Argon2id or parameters outside 19–512 MiB and 2–10 iterations. Nothing is derived; a security warning is shown.
  - Derives MK in the worker and decrypts AK (`fam/v1/ak/{userId}/{v}/mp`). An AEAD failure means a wrong password.
  - Decrypts the private keys and checks that they match the served public keys and that the self-signature verifies.
  - Opens your **own** copy of each vault key (wrapped under AK) and checks the vault metadata's `type` and `owner` against the database columns. A personal vault that fails these checks, or that comes with a key sealed by someone else, stops the unlock as an integrity failure. Other vaults that fail are skipped.
  - A key **sealed by someone else** is never opened at this point: anyone who knows your public key, including the server, can make one. It is checked right after the unlock ([invite, accept and confirm](#invite-accept-and-confirm-vault-members)); until then the vault shows "Checking the key…".
  - Reads the vault versions your devices recorded in the encrypted contacts, so an older version of a vault is refused from the start.
  - If the contacts are missing, older than this device has seen or don't open, a red banner says so on every page. Passwords stay usable, but sharing is paused until you choose **Start a new list** or **Use the older list**.
  - If no personal vault is listed at all, the unlock is refused too, with its own message: the server may be withholding it, or an account deletion didn't finish. The screen offers **Finish deleting my account**, which needs only the login password (step-up) and `DELETE /account`, no keys.
  - Runs the reuse check **before** loading the key ring, then forgets the login password.
- **What the server learns:** it gets nothing derived from the master password during unlock, and it doesn't learn whether an unlock succeeded. The unlock throttle is UX only; offline guessing is limited by Argon2id.

#### Observations for reviewers (from the code)
- Sign-in, forgot-password and registration all answer the same way, in about the same time, whether or not the email has an account (findings 1–3, fixed).


### Auth key enforcement
*Screens: none · SECURITY-GUIDE.md: 7.16, 8.1*

#### How to use
Nothing to do as a user. Every change you make (items, folders, vaults, settings, sessions) silently carries proof that you unlocked with your master password. You only notice this feature if something goes wrong: the app locks and the unlock screen says "Your session couldn't prove your master password. Unlock again."

#### How it works behind
- **Why:** there is no MFA and the login password can be reset by email. So a signed-in session is trusted to *read ciphertext* only. Every change must also prove knowledge of the master password.
- **Key:** `AuthK = crypto_kdf_derive_from_key(32, 1, "fam_auth", AK)`. AK can only be obtained by unlocking with the MP (there is no recovery key), so AuthK is that proof. The key ring derives AuthK once at unlock, keeps it as a `Uint8Array` and zeroes it on lock. It is never persisted.
- **Client:** the RTK Query base query adds `X-Auth-Key: base64(AuthK)` to every POST/PUT/PATCH/DELETE, except the allow-list: anything under `/auth/`, `PUT /account/password` and `DELETE /account`. If the key ring is locked, the request is not sent at all (internal error `LOCKED`). On a 403 with error key `AuthKey`, the client locks the key ring and shows the message above.
- **Server check:** one pipeline behavior, `CommandAuthKeyBehavior`, runs for every command after the current-user behavior and before validation. `BaseCommand<T>` implements `IRequiresAuthKey`, so new commands are covered by default. The header must decode to exactly 32 bytes. The server compares `SHA-256(header)` with `UserKeys.AccountKeyAuthHash` using `CryptographicOperations.FixedTimeEquals`. A missing, malformed or wrong key all give 403 `{ isValid: false, errors: { AuthKey: [...] } }`.
- **Allow-list (`[AuthKeyExempt]`):** registration, login, refresh, logout, login password change, forgot/reset login password, email confirmation and resend, step-up, account deletion. `AuthKeyCoverageTests` pins this exact list; adding a command to it fails the test until SECURITY-GUIDE.md 7.16 and the test are changed together. Queries (GET) never need the key. Background jobs don't go through the command pipeline.
- **Stored:** only `AccountKeyAuthHash = SHA-256(AuthK)` in `UserKeys`. AuthK is uniformly random 256 bits, so a fast hash is enough; a database reader can't use the hash.
- **Audit and email:** every failure writes an `AuthKeyFailed` audit row (command name, reason `Missing` or `Invalid`, whether an email was sent). The user is emailed ("failed auth key check"), at most once per hour; the throttle reads recent `AuthKeyFailed` rows, so no extra table is needed.
- **Logging:** the `X-Auth-Key` header is never logged (request logging allow-lists headers; a test sends the header and checks the logs).

### Lock and auto-lock
*Screens: A5, app shell (lock section), P1 (lock preferences) · SECURITY-GUIDE.md: 7.3, 8.2*

#### How to use
1. While unlocked, click **Lock now** (in the navigation drawer or app bar). The app goes to the **Unlock** screen at once, in all its open tabs. An edit you hadn't saved in another tab is lost.
2. The drawer shows "Unlocked. Locks after 15 min idle." (or your own setting).
3. If you don't touch the mouse, keyboard or screen for that long, the app locks by itself, in that tab only. The Unlock screen reminds you of it: "Locks after 15 minutes of inactivity."
4. To continue, type your master password and click **Unlock**. You return to the screen you were on. You stay signed in; only the master password is needed.
5. Signing out also locks, in all open tabs, without waiting for the server.
6. The idle time (1–240 minutes, default 15) and the clipboard clear delay (5–300 seconds, default 30) are changed in **Settings → Locking** (see *Settings and account*).

#### How it works behind
- **Client:** `useIdleLock` listens for `pointerdown`, `pointermove`, `keydown`, `wheel` and `touchstart`. Background tabs throttle timers and a sleeping device stops them, so when the tab becomes visible or focused after the limit has passed, it locks immediately instead of counting that as activity.
- **Lock:** `keyRing.lock()` runs `sodium.memzero` on AK, the X25519 private key, the Ed25519 seed and secret key, AuthK and every VK and IK, drops the references and emits `onLocked`. Decrypted item and folder view models live in React memory (never Redux) and are dropped on that event. A Redux guard test proves Redux holds no keys or plaintext after lock. The access token stays, so the user remains signed in.
- **Limits of wiping:** best effort in a browser. Key buffers are zeroed, but JS strings (typed passwords, decrypted JSON) stay until garbage collection.
- **API:** `GET /account/preferences` returns the saved values or the defaults. `PUT /account/preferences` replaces them, answers 200 with the saved values, and needs `X-Auth-Key` like every command.
- **Stored:** `UserPreferences` (PK/FK `UserId`, cascade delete): `AutoLockMinutes` 1–240, `ClipboardClearSeconds` 5–300, `UpdatedAt`. Both ranges are enforced by the validator and by SQL check constraints. Plaintext; low sensitivity. The row is created on the first PUT.
- **Failure mode:** if loading preferences fails, or a value is outside its range (`withinRange`), the client uses the default (15 min, 30 s).
- **Sign-out** (`store/auth/signOut.ts`): `signOut()` first ends the session here (keys wiped, token forgotten, other tabs told), then sends `POST /auth/logout` with `keepalive` and a limit of 10 seconds. Without a successful answer, the state gets the notice `signOutUnconfirmed`. An access token or an unlock that arrives after the sign-out is dropped (`watchSession`), and signing in waits for the running request.

### Login password reuse change and reset
*Screens: A6 (change login password), A7 (forgot / reset password); links on A1 and A5 · SECURITY-GUIDE.md: 7.2, 7.11, 7.13*

#### How to use
**Forced change at unlock (A6)**
1. Sign in, then type your master password to unlock.
2. If your login password is the same as, or very close to, your master password, you land on **Change your login password** instead of your vault. Nothing from the vault is shown yet.
3. Type a **New login password** (at least 12 characters, not like your master password) and **Confirm new login password**.
4. Click **Change and continue**. Your vault opens. Your other devices are signed out; this one stays signed in.

**Forgot login password (A7)**
1. On the sign-in screen click **Forgot login password?**.
2. Enter your email and click **Send reset link**. You always see "Check your inbox", whether or not the account exists.
3. Open the emailed link (valid for 1 hour). On **Choose a new login password**, type and confirm the new password and click **Set new login password**.
4. Every device is signed out. Sign in with the new password. Your vaults are not affected: you still unlock with your master password.

#### How it works behind
- **Reuse check (client only):** the login password is kept in memory from sign-in until the first unlock, then compared with the MP and wiped. It counts as reuse when equal, or equal after Unicode NFKC, lower-casing and removing trailing non-letters (e.g. MP `Correct-Horse-1!` vs login `correct-horse`). The server never sees the MP, so this check can only be done on the client. During A6 the decrypted account is held as a *pending unlock* and loaded into the key ring only after the change succeeds.
- **Change:** `PUT /account/password { currentPassword, newPassword }`, auth-key exempt. A wrong current password counts toward Identity lockout (5 failures → 15 minutes). The new password must differ from the current one, be at least 12 characters and pass the Have I Been Pwned k-anonymity check (only the first 5 hex characters of the SHA-1 are sent; fails open if HIBP is unreachable). Identity replaces the security stamp. The current session's refresh tokens are re-bound to the new stamp; all other sessions are revoked.
- **Forgot:** `POST /auth/forgot-password { email }` always answers 202. Only a confirmed account gets an email with `{FrontendConfig:BaseUrl}/reset-password#userId=…&token=…` (Identity reset token from its own `PasswordResetTokenProvider`, lifetime 1 hour). Rate limit `auth`: 10/min per IP and 5/min per email. The email is sent by the background outbox, so the response time is the same for existing and unknown accounts.
- **Reset:** `POST /auth/reset-password { userId, token, newPassword }` → 204. Unknown user, unconfirmed account and bad/used/expired token all give the same "invalid link" error. A reset clears a lockout and revokes **all** sessions.
- **Why exempt from the auth key:** a reset only gives access to ciphertext. The vault still needs the MP, and no data can be changed without AuthK.
- **Audit and email:** `LoginPasswordChanged` or `LoginPasswordReset` (with the number of sessions revoked). Both send the "login password changed" email.
- **Sessions:** revoked sessions stop working at once (see *Devices and sessions*), and the other devices are announced again at their next sign-in.

### Step-up authentication
*Screens: P4 · SECURITY-GUIDE.md: 7.10, 7.12, 7.15, 8.1*

#### How to use
1. Start one of the most sensitive actions: change master password, rotate account keys, change account email, delete account, or transfer family ownership.
2. A **Confirm it's you** dialog opens: "Enter your login password to continue. We won't ask again for 5 minutes."
3. Type your **Login password** and click **Confirm**. The action continues on its own.
4. A wrong password shows "That login password is incorrect." After 5 wrong attempts the account is locked for 15 minutes.
5. Within the next 5 minutes, other sensitive actions don't ask again.

#### How it works behind
- **API:** `POST /auth/step-up { password }` (signed-in session required, auth-key exempt). It checks the login password with Identity and returns a **new access token for the same session** with a `step_up_at` claim (Unix seconds). A wrong password counts toward Identity lockout (5 attempts, 15 minutes); a locked account is refused before the password is checked, so it can't be used as a guessing oracle.
- **Server check:** commands marked `[RequiresStepUp]` go through `CommandStepUpBehavior` (after current user, before the auth-key check). No claim, or a claim older than `JwtConfig:StepUpMinutes` (default 5, allowed 1–15) → 403 with error key `StepUpRequired`. A claim from the future is accepted only within 30 s of clock skew. The claim is inside the signed JWT, so the client can't forge it.
- **Marked commands today:** `ChangeMasterPasswordCommand`, `RotateAccountKeysCommand`, `RequestEmailChangeCommand`, `DeleteAccountCommand`, `DeleteUserCommand`, `TransferFamilyOwnershipCommand`. `StepUpCoverageTests` fails if one of them loses the marker.
- **Step-up does not replace the auth key:** those actions still need `X-Auth-Key`. Step-up is exempt from the auth key because it changes no data; requiring it would only block step-up while locked.
- **Client:** `useStepUp().requireStepUp()` decodes the token's `step_up_at` and skips the dialog while it is fresh (UX only; the API re-checks). The base query also catches a `StepUpRequired` 403, opens the dialog and retries the request once. Only one dialog runs at a time.
- **Design detail:** a token obtained through `/auth/refresh` does not carry the claim. If the 10-minute access token is refreshed inside the window, the user is asked again.
- **Audit:** `StepUp` and `StepUpFailed` (target: the session), plus `AccountLockedOut` when the lockout starts.
- **Note:** the dialog has no "Forgot login password?" link (reset screens are for signed-out users).

### Devices and sessions
*Screens: P5 · SECURITY-GUIDE.md: 6.2 (RefreshTokens), 7.16, 8.1*

#### How to use
1. Open **Settings**, then **Devices and sessions**. Settings shows the number of signed-in devices and a **Check** hint if a new device signed in recently.
2. The page lists **This device** and **Other devices**, each with browser and system ("Chrome on Windows"), when it signed in and when it was last active.
3. If a device signed in during the last 7 days, a **Was this you?** alert appears with **Sign it out** and **It was me**. "It was me" only hides the alert on this page.
4. Click **Sign out** next to a device and confirm. That device must sign in again with the login password.
5. Click **Sign out all others** and confirm to keep only this device.
6. With no other sessions you see "No other devices are signed in."

#### How it works behind
- **Session = refresh-token chain.** `RefreshTokens` stores a **hash** of each refresh token, `SessionId`, device name, user agent, IP, security stamp, created/last used/expires/revoked times and `ReplacedByTokenHash` (rotation and reuse detection). A session is signed in while its chain has an active head (not revoked, not replaced, not expired). Refresh tokens live 14 days, a session at most 90 days from its sign-in (`SessionStartedAt`); access tokens 10 minutes.
- **API:** `GET /account/sessions` returns id, device name, browser, OS, createdAt, lastUsedAt, isCurrent, isNewDevice; the IP address is **not** returned and no location is shown. `GET /account/sessions?summary=true` returns `{ total, others, hasNewDevice }`. "New device" = a `NewDeviceLogin` audit for that session less than 7 days old.
- **Revoke:** `DELETE /account/sessions/{id}` and `DELETE /account/sessions?except=current`. Both **need `X-Auth-Key`**. Someone with only the login password can still sign out every other device by changing the login password. The current session can't be revoked by ID (400; use sign out). An unknown, ended or someone else's session ID → 404. Any `except` value other than `current` → 400.
- **Immediate effect:** every access token carries `sid`. The JWT `OnTokenValidated` hook asks `SessionValidator` whether the session is still signed in (memory cache, 1 minute) and fails with 401 otherwise. Everything that ends sessions clears their cache entries, so the effect is immediate on that server instance: revoke, logout, refresh-token reuse detection, login password change or reset, account email change and account key rotation. Tokens without `sid` are refused.
- **Audit:** `SessionRevoked`, one row per session ended.

### Items API
*Screens: none (data layer for V1, V3, V4) · SECURITY-GUIDE.md: 5.2–5.4, 6.2 (Items, ItemRevisions), 7.4, 8.1*

#### How to use
Nothing to do as a user. This is the storage and permission layer behind the item screens. What you notice: if one item is damaged, only that item shows "This item can't be opened"; the rest of the list works. Open it and tap **Move to trash** to get rid of it (Edit or Manage). From the trash you can delete it for good.

#### How it works behind
- **Keys:** each item has a random 256-bit IK. The payload JSON (5.4) is padded to a multiple of 256 bytes (`sodium_pad`) and encrypted with XChaCha20-Poly1305 under IK, AAD `fam/v1/item/{itemId}/{revision}`. IK is wrapped under the vault's current VK, AAD `fam/v1/ik/{vaultId}/{itemId}/{vkVersion}`. Blob format: `0x01 ‖ 24-byte nonce ‖ ciphertext ‖ 16-byte tag`; the AEAD's associated data is the version byte plus the AAD string. The client generates the item ID (UUID v4) because it is part of the AAD.
- **Endpoints** (all under `/vaults/{vaultId}/items`):
  - `GET` (`?deleted=false` by default) and `GET /{id}`: View permission. Return ciphertext only: id, folderId, encryptedItemKey, itemKeyVaultKeyVersion, encryptedPayload, revision, updatedAt, updatedByUserId, deletedAt, rowVersion.
  - `POST`: Edit. Checks: wrapped key exactly 73 bytes with version byte 0x01; payload ≤ 64 KiB with a valid header; `itemKeyVaultKeyVersion == Vault.CurrentKeyVersion` (else 400); folder in the same vault; ID new (else 409 `Conflict`). Stores `Revision = 1`. 201 + Location.
  - `PUT /{id}` `{ folderId, encryptedPayload, revision, rowVersion }`: Edit. A different row version → 409 with the current item in `result`. `revision` must be current + 1 (400). An item that isn't under the vault's current key version can't be edited (400 on `ItemKeyVaultKeyVersion`). A trashed item can't be edited. A concurrent save that wins the race is detected and also answered 409.
- **Authorization:** every handler goes through `IVaultAccessService`. A non-member, a pending/invited member or an expired membership → 404 (the vault's existence is not revealed). A View member writing → 403 (error key `Permission`).
- **Stored:** `Items` (ciphertext columns `EncryptedItemKey` varbinary(73), `EncryptedPayload`; plaintext `VaultId`, `FolderId`, `Revision`, created/updated by and at, `DeletedAt`, `RowVersion`). On edit, the previous payload moves to `ItemRevisions` (PK `ItemId, Revision`, with its original author and time). Only the last `ItemsConfig:MaxRevisions` = 10 earlier versions are kept. User ID columns have no foreign key, so items outlive former members.
- **Server sees:** item count per vault, padded sizes, timestamps, who edited, revision numbers. Never titles, usernames, passwords or URLs.
- **Client:** decrypts VK → IK → payload in the module-scoped key ring, only for items under the vault's current key version (another version is shown as damaged), validates the JSON with `zod`, and isolates failures per item. Decryption runs in chunks of 25 that yield to the browser (deviation: no Web Worker, so keys aren't copied into a second context). Decrypted data is never put in Redux.
- **Audit:** `ItemCreated`, `ItemUpdated` (vault ID and revision only).

### Items list, search and details
*Screens: V1, V2, V3 · SECURITY-GUIDE.md: 5.4, 8.2*

#### How to use
1. After unlocking you see **All items**: every item from every vault you can open, sorted by title. Items outside My vault show a vault label.
2. If you have no items yet (V2), you see **Add your first item** with an **Add item** button.
3. Type in **Search items (Ctrl+K)**. Results update as you type. Search looks at titles, usernames, websites and notes, ignores case and accents, and every word must match. "Search runs on this device."
4. Use the vault filter (**All vaults** / a vault name, or the vault list in the drawer) to show one vault.
5. Click an item to open it (V3). On wide screens the list and the item are side by side.
6. The password and hidden custom fields are masked. Click the eye icon (**Show …**) to reveal, or the copy icon (**Copy …**). A message says "Copied. Clears in 30 s, or when you come back here." If you are in another window when the time is up, the app clears the clipboard as soon as you come back, unless you copied something else. If your browser doesn't allow it, a message says so, with a **Clear clipboard** button.
7. Website addresses open in a new tab. The item also shows who can see it and "Edited … by you" or "by another member".
8. The **More actions** menu holds Edit and History (Edit is hidden for View-only access).
9. A red mark next to a title ("Older version") means the server sent an earlier version of the item than your devices have already seen. Open it to read the warning: "This is an older version than your devices have seen. Someone may have put it back on the server, so check the password before you use it." You can still read the item. If the version is right, for example after a restored backup, click **Use this version** and the mark goes away.

#### How it works behind
- **Client only:** no new API. The `allItems` query sends one `GET /vaults/{id}/items` per active vault. If some vaults fail, the others still show, with a warning and retry.
- **Search:** an in-memory index over title, username, URLs and notes, built from decrypted data. Never persisted, never sent. Passwords, custom fields and TOTP secrets are not indexed. The server cannot search because it can't read titles.
- **Decrypted data** lives in React memory only (not Redux, not browser storage) and is dropped on lock.
- **Clipboard** (`hooks/useClipboard/clipboard.ts`): after the user's `ClipboardClearSeconds` (default 30), the app clears the clipboard if `navigator.clipboard.readText()` still returns the copied value. Browsers allow that only while the page has focus, so without it the app waits for the window's `focus` event. Locking makes it due at once. Until then the app remembers a keyed hash of the value (`textMatcher`), not the value. If the browser refuses, `features/ClipboardNotice` says so and clears it on a click. A copy stays in the clipboard if the user never comes back to the app or closes it first.
- **Reveal:** revealed secrets are masked again when the window loses focus.
- **Links:** only `http(s)` addresses become links (`safeWebAddress`), with `target="_blank"` and `rel="noopener noreferrer"`. Anything else (e.g. `javascript:`) is shown as plain text.
- **Vault names:** decrypted from vault metadata under VK; a vault whose metadata can't be opened is shown as "Unnamed vault".
- **Older versions:** each edit and move raises the item's revision, which is part of the AAD, so it can't be faked. `useSeenRevisions` records the highest revision of every item that opens (`items` section of the encrypted contacts, `rememberRevisions`) and marks an item with a lower one (`isOlder`). When a mark appears, it loads the items once more, so the mark goes away by itself if only the list on this device was old. **Use this version** (`acceptRevision`) saves the lower revision for all your devices. The edit form shows the same warning.
- **Deviation:** no "Created" date in the details (the API returns only `updatedAt` and `revision`).

### Create and edit items
*Screens: V4 · SECURITY-GUIDE.md: 5.4, 7.4*

#### How to use
1. Click **New item** (app bar or list). The **New item** form opens.
2. Choose the **Vault** (only vaults where you can edit are offered; defaults to My vault or the vault you were filtering) and the **Item type**: **Login**, **Secure note** or **Card**.
3. Fill in **Title** (required, up to 200 characters), **Username or email**, **Password** (with reveal and a strength meter), websites (**Add website**), **Notes** (up to 10,000 characters) and custom fields (**Add field**, with **Label**, **Value** and a **Hidden field** switch).
4. For a card, the form adds Cardholder name, Card number, Expiry and Security code as custom fields (number and code hidden).
5. Click **Save item**. "Encrypted on this device before it's saved." You land on the item.
6. To edit: open the item, **More actions → Edit**, change fields, **Save item**. The vault of an existing item can't be changed here.
7. Leaving with unsaved changes asks you to **Discard changes**.
8. If someone else saved the item while you were editing, **Someone else changed this item** opens. Per field choose **Your version** or **Their version**, or use **Keep all of mine** / **Use all of theirs**, then **Save my choices**.

#### How it works behind
- **Create:** the client validates the payload with `zod`, generates a UUID v4 item ID and a random IK, encrypts the padded payload for revision 1 (AAD `fam/v1/item/{itemId}/1`), wraps IK under the vault's current VK and sends `POST /vaults/{vaultId}/items` with `X-Auth-Key`. If the vault key was rotated meanwhile (400 on `ItemKeyVaultKeyVersion`), it reloads `/vaults` and retries once.
- **Edit:** same IK, `revision + 1`, new AAD `fam/v1/item/{itemId}/{revision+1}`, `PUT` with the `rowVersion` the edit started from. If the vault got a new key while the form was open, the client fetches the item again first: unchanged content is saved on top of it, a newer revision opens the conflict dialog. The edit is a full update, including `folderId`.
- **Limits (client schema):** title 200, username 500, password 1,000, up to 20 URLs of 2,048, notes 10,000, up to 50 custom fields (label 100, value 2,000). Encrypted payload ≤ 64 KiB on both sides ("This item is too large to store").
- **Conflict (409):** the response contains the server's current item. The client decrypts it, lists only the fields that differ, and saves the merge on top of the server's revision with the server's row version. Closing the dialog overwrites nothing. Nothing is silently lost: the overwritten version also goes to history.
- **Permissions:** the vault picker hides View-only vaults; the API returns 403 anyway if a View member tries.
- **Cards:** the 5.4 schema has no card fields, so card data is stored as custom fields. Empty custom fields are not saved. An existing `totpSecret` is preserved on edit.
- **Plaintext lifetime:** a lock unmounts the form without asking, so a draft never outlives the unlocked session. Drafts are never stored.
- **Server sees:** only ciphertext, sizes rounded to 256-byte blocks, revision number and author.

### Password generator
*Screens: V5, V4 (dialog) · SECURITY-GUIDE.md: 8.2*

#### How to use
1. Open **Generator** from the navigation (on phones, the generator icon in the items app bar). The **Password generator** shows a generated value at once.
2. Choose **Password** or **Passphrase**.
3. Password options: **Length** (8–128, default 20), **Uppercase**, **Lowercase**, **Digits**, **Symbols** (`! @ # $ % ^ & * - _ = + ?`), **Avoid look-alike characters** (leaves out I, l, 1, O and 0). The last enabled class can't be switched off.
4. Passphrase options: **Words** (3–12, default 5), **Separator** (Hyphen, Dot, Underscore, Space, None), **Capitalize words**, **Include a number**.
5. The value shows its strength and "N bits of entropy". Click **Generate again** for a new one, or **Copy** (the clipboard is cleared after your delay).
6. While editing an item, click **Generate password** under the password field. Choose options, then **Use password**. The field is filled and the strength meter updates.

#### How it works behind
- **Client only.** No API call. "Generated on this device. We don't keep a history."
- **Randomness:** every character, word and the shuffle use libsodium `randombytes_uniform` (no modulo bias). `Math.random` is banned by an ESLint rule and a test.
- **Password:** one character from each enabled class, the rest from the union of the classes, then a Fisher-Yates shuffle. So every enabled class is always present.
- **Passphrase:** words from the EFF large wordlist (7,776 words, CC BY 3.0 US), bundled as a static asset and loaded lazily the first time the passphrase tab is used. The optional number is one random digit appended to one random word.
- **Entropy:** password = length × log2(pool size). Passphrase = words × log2(7776), plus log2(words) + log2(10) for the number. Meter: weak < 40 ≤ fair < 60 ≤ good < 80 ≤ strong (bits).
- **Memory:** the last options are kept in a module variable for the session only (gone on reload; nothing in browser storage). The generated value only exists while the screen or dialog is open.
- **Note:** there is no "Use in a new item" link, because it would pass the secret through the URL or history state.

### Item history
*Screens: V6 · SECURITY-GUIDE.md: 6.2 (ItemRevisions), 7.4*

#### How to use
1. Open an item, then **More actions → History**. The screen **History of {title}** opens.
2. The **Versions** list shows the **Current** version and earlier ones, each with who ("You" or "Another member"), when, and a summary such as "Password changed", "Website added" or "Item created". "We keep the last 10 versions."
3. Click a version to see its full content. Secrets are masked, with reveal and copy.
4. To go back to an old version, click **Restore this version** and confirm. It is saved as a new current version; nothing is lost.
5. View-only members see the history but not Restore. A damaged version shows "Can't be opened" and can't be restored. Moving the item to another vault and back clears its whole history, damaged versions included.

#### How it works behind
- **API:** `GET /vaults/{vaultId}/items/{id}/revisions` (the vault in the URL authorizes the call). View permission via `IVaultAccessService`; non-member, pending/expired member or an item outside that vault → 404. Returns the earlier versions only (`revision`, `encryptedPayload`, `createdByUserId`, `createdAt`), newest first. Also works for trashed items.
- **Stored:** `ItemRevisions` holds the old payload ciphertext under the **same IK**. Each edit moves the previous payload there with its original author and time. Only the last 10 earlier versions are kept (`ItemsConfig:MaxRevisions`). Revisions are deleted with the item (cascade).
- **Client decryption:** each revision is opened with IK and the AAD of its own number, `fam/v1/item/{itemId}/{revision}`. A damaged revision fails alone. The AAD also means the server can't swap revisions or reorder them without a decryption failure.
- **Change summary:** computed on the client by comparing each version with the one before (`diffPayloads`). The server can't compute it because it can't read payloads. A version whose predecessor is no longer kept shows as "Edited".
- **Restore:** no special endpoint. The client encrypts the old payload as `current revision + 1` with `encryptItemEdit` and sends a normal `PUT` (Edit permission, `X-Auth-Key`, row version). A 409 means someone saved meanwhile; the history reloads.
- **Audit:** a restore is an `ItemUpdated`.
- **Names:** authors show as "You" or "Another member" here; member names come from the encrypted roster.

### Trash and purge
*Screens: V7, V3 · SECURITY-GUIDE.md: 6.2 (DeletedAt), 7.16 (background jobs)*

#### How to use
1. Open an item, **More actions → Move to trash**, and confirm. You return to the list. A message "Moved to the trash." offers **Undo**.
2. Open **Trash** (drawer on wide screens, trash icon in the items app bar on phones). Each row shows when it was deleted and "N days left".
3. Click **Restore** to put an item back unchanged.
4. To delete one item for good: **More actions → Delete now**, then **Delete for good**. Its history is deleted too. This can't be undone.
5. Items are deleted automatically 30 days after they were moved to the trash. An empty trash shows "Trash is empty."
6. View-only members can't trash, restore or delete.

#### How it works behind
- **Endpoints** (deviation: vault-scoped, because the vault in the URL authorizes the call). All need Edit and `X-Auth-Key`:
  - `DELETE /vaults/{vaultId}/items/{id}`: sets `DeletedAt` (and who deleted it). Trashing an already trashed item is a no-op (204, the 30 days don't restart).
  - `POST /vaults/{vaultId}/items/{id}/restore`: clears `DeletedAt`. No-op if not trashed.
  - `DELETE /vaults/{vaultId}/items/{id}?permanent=true`: only for a trashed item (else 400 `DeletedAt`). Deletes the row; revisions and favorites go by cascade.
  - `GET /vaults/{vaultId}/items?deleted=true`: View. Trashed items include `purgeAt` (`DeletedAt` + retention), so the client shows real days left without knowing the config.
- **Authorization:** non-member or item not in that vault → 404; View member → 403.
- **Soft delete keeps everything:** payload, IK, revision, `UpdatedAt` and history stay, so restore is exact. A trashed item can't be edited. Trashed items stay part of the vault for key rotation.
- **Purge job:** `TrashPurgeJob`, an `IMaintenanceJob` run by `MaintenanceHostedService` 1 minute after startup and then daily. It deletes items whose `DeletedAt` is older than `ItemsConfig:TrashRetentionDays` (default 30; exactly 30 days is still restorable) with one `ExecuteDelete`. It runs without a user or auth key (7.16: it only carries out what a user started with their auth key) and writes no audit rows.
- **Audit:** `ItemTrashed`, `ItemRestored`, `ItemPurged` (vault ID and revision only).
- **See also:** "Empty trash", the trash count and "who deleted it" are described in *Trash: empty trash and trash count* and *Trash: who deleted an item*.

### Folders
*Screens: V1 (drawer and filters), V4 (folder picker) · SECURITY-GUIDE.md: 3.1, 3.3, 5.3, 6.2 (Folders), 8.1*

#### How to use
1. Open a vault's items (choose a vault in the filter or drawer). On wide screens the drawer shows **Folders of {vault}**; on phones use the **Filter by folder** button.
2. With Edit access, open **Folder actions** next to the filters: **New folder** (or **New folder here** inside a folder), **Rename or move folder**, **Delete folder**.
3. In the **New folder** dialog, type a **Name** (up to 100 characters), choose where it goes (**Inside**: **Top level of the vault** or another folder) and click **Create folder**. In a shared or family vault a hint says "Everyone in this vault sees every folder. Use a separate vault for a different audience."
4. To move a folder, pick a new place under **Inside** in **Rename or move folder**. You can't move a folder into itself or one of its sub-folders.
5. **Delete folder** moves its items and sub-folders up one level. No item is deleted.
6. Click a folder to filter the list (sub-folders included). In the item form, the **Folder** field lists only folders of the chosen vault, or **No folder**.

#### How it works behind
- **Folders are for tidiness only.** They never change who can see an item; access is per vault.
- **Encryption:** the name is stored as padded JSON `{ name }`, encrypted under VK with AAD `fam/v1/folder/{vaultId}/{folderId}/{vkVersion}`. The client generates the folder ID because it is part of the AAD. The server sees the tree structure (parent IDs) and counts, not names.
- **Endpoints:** `GET /vaults/{vaultId}/folders` (View); `POST` (Edit, 201 without Location); `PUT /{id}` (Edit; full update of `parentFolderId`, `encryptedName`, `keyVersion`, `rowVersion`; the client always re-encrypts the name under the current key version); `DELETE /{id}` (Edit). All changes need `X-Auth-Key`. Non-member or another vault's folder → 404; View member → 403.
- **Server checks:** encrypted name ≤ 1 KiB + 41 bytes overhead; `keyVersion == CurrentKeyVersion`; parent in the same vault; new ID (else 409); stale row version → 409 with the current folder; no cycles (direct or deep → 400). For concurrent moves, every folder on the new parent's path is marked modified, so their row versions are checked at save; two moves that would together form a cycle can't both commit (second → 409).
- **Delete:** items (including trashed ones) and sub-folders move to the parent in the same save. If someone adds content meanwhile, the FK refuses the delete → 409.
- **Items:** create and edit now check that `FolderId` belongs to the item's vault (400 `FolderId` otherwise, also after a race).
- **Stored:** `Folders` (`Id`, `VaultId`, `ParentFolderId`, `EncryptedName`, `KeyVersion`, `RowVersion`) and FK `Items.FolderId`. Folder FKs are `NoAction`; deleting a vault still removes its folders and items.
- **Audit:** `FolderCreated`, `FolderUpdated`, `FolderDeleted` (vault and parent IDs only).
- **Deviations:** the drawer shows the tree of the open vault only. Folder names are re-encrypted on key rotation.


### Favorites
*Screens: V1 (`/items?filter=favorites`), V3, V4 · SECURITY-GUIDE.md: 6.2 (UserItemPreferences), 7.16*

#### How to use
1. Open an item (V3). Tap the star, or open the item menu and choose **Add to favorites**. Tap again (or **Remove from favorites**) to undo.
2. On larger screens (md and up) each row in the item list also has a star. On phones the stars appear only on V3, which keeps long lists fast.
3. When you create or edit an item (V4), turn on **Add to my favorites**. The text under it says: "Only you see your favorites, even in shared vaults."
4. In the item list, favorites come first under **Favorites**. **All items** below lists everything, favorites included.
5. To see only favorites from every vault, choose **Favorites** in the drawer (md and up) or the **Favorites** chip (phones). With none yet, the list shows "No favorites yet".
6. The star changes at once. If the server refuses, it flips back and a snackbar says "Your favorite couldn't be saved. Try again."

#### How it works behind
- **Not encrypted, on purpose.** A favorite is a personal, low-sensitivity flag (6.2). It is stored in plaintext, so the server knows which item IDs you starred. It still cannot see what the items are.
- **API:** `PUT /vaults/{vaultId}/items/{id}/favorite { isFavorite }`. It lives under the vault route, like every other item endpoint.
- **Server checks:** the call goes through `IVaultAccessService.RequireView`, so any active, unexpired member can set it, View included. Non-members, invited or pending members, expired members, a missing item and an item from another vault all get 404. The request needs `X-Auth-Key` like any command. Setting a value that is already set does nothing. Two requests at the same moment end in the same state.
- **Stored:** table `UserItemPreferences` with primary key `(UserId, ItemId)`. A row exists only while the item is a favorite. Removing the star deletes the row.
- **Clean-up:** both foreign keys cascade. Rows go when the item is purged (also by `TrashPurgeJob`), when the vault is deleted, or when the account is deleted. When someone loses access (removed, leaves, access expires) or an item moves to a vault they are not in, the server deletes their rows for that vault.
- **Per user:** item responses (list, single GET, update result, conflict body) carry `isFavorite` for the caller only. Other members never see your favorites.
- **Client:** `useItemFavorite` updates the cached lists right away and undoes the change if the API refuses. On V4 the favorite is saved in a second call after the item, because it is not part of the encrypted payload. If only that call fails, the item is still saved and a warning says "use the star to try again".
- **Audit:** none (a personal preference, not a security event).

### Public keys, fingerprints and pinned contacts
*Screens: S6 (`/people/:userId/verify`), S7 (`/people/:userId/key-changed`), P7 (partly) · SECURITY-GUIDE.md: 5.3, 5.5, 6.2 (EncryptedContacts), 7.6*

#### How to use
1. **Show your fingerprint:** go to **Settings → Encryption keys**. **Your fingerprint** is 40 digits in 8 groups of 5.
2. **Compare with someone (S6, "Compare fingerprints"):** open it from a person's row on a vault page (**Compare fingerprint**). When you add someone you haven't compared with, the same comparison opens as a dialog. Ask the person to read their fingerprint from their own Settings, in person or on a call.
3. If every group matches, tap **Mark as verified**. The pin is saved for all your devices.
4. If the groups differ, tap **They don't match**. Nothing is shared with those keys, the mismatch goes into your security activity, and the person gets a red **Doesn't match** chip.
5. Until you compare, the person's keys are pinned as **Not compared** (trust on first use) when **you** choose them: you look them up to share something, you accept a vault key from them, or you keep them in a vault when its key changes. You can't add them to a vault before you compare. Just seeing someone in a vault's list, or opening S6, pins nothing.
6. **If their keys change (S7, "Fingerprint changed"):** a red warning explains why it can happen. Choose **Compare fingerprints** (goes to S6) or **Not now**. S7 appears once per session for each person. After that a red **Changed** chip shows wherever the person appears. Until you compare again, your device gives them no vault key.
7. **If a known email leads to another account**, or a person you know uses another email, the same warning appears with its own explanation. It happens when someone registers again or changes their email address. Compare fingerprints to continue.

#### How it works behind
- **Fingerprint:** BLAKE2b-256 of `fam/v1/fp/{userId}/{hex(encPub)}/{hex(sigPub)}`. The 32-byte hash is split into 8 big-endian 4-byte numbers, each taken modulo 100000 and shown as 5 digits (about 132 bits).
- **API:**
  - `GET /users/lookup?email=` matches the exact email, only for **confirmed** accounts. Without that, anyone could register someone else's address and be trusted on first use. Rate limit `lookup`: 10 per user per minute (appsettings). Found and not found run the same query and write the same `UserLookup` audit entry. The entry records only whether the person was found, never the email.
  - `GET /users/{userId}/keys` answers for yourself, for someone who shares a vault with you (your own row not expired), or for an accepted member of the same family. Anyone else gets 404.
  - `PUT /account/contacts { encryptedContacts, expectedRowVersion }` needs the auth key. The blob is at most 256 KiB. It uses the `UserKeys` row version for concurrency: on 409 the server returns its blob and the client merges both (`mergeContacts`), without losing a pin, rejection, vault record or item record it has in memory.
  - `POST /account/activity { action: "fingerprintMismatch", targetUserId }` needs the auth key. It accepts an allow-list of actions only and writes a `FingerprintMismatch` audit entry.
- **Client:** `lookupPerson` checks the Ed25519 self-signature over `fam/v1/sig/keys/{userId}/{akVersion}/{hex(encPub)}/{hex(sigPub)}`, computes the fingerprint and compares it with the pins, by user ID and by email (`comparePerson`). The result is one of five states: `new`, `match`, `verifiedMatch`, `changed`, `rejected`. A bad signature, or keys for the wrong user, is treated as an attack: nothing is pinned. `canShareWith` allows only `new`, `match` and `verifiedMatch`, and decides about key delivery, rotations and accepting keys. Adding someone needs `isCompared`, which allows only `verifiedMatch`; `isStillCompared` checks it again right before the invitation is built. `lookupPerson` only reads. `resolvePerson` also pins a `new` person and is used only for people the user picked. People named by the server (vault members, granters, accepted invitations) are only looked up, or the server could get a stranger pinned.
- **Stored:** pins live in `UserKeys.EncryptedContacts`: XChaCha20-Poly1305 under AK, AAD `fam/v1/contacts/{userId}/{akVersion}`, padded. The server cannot read or forge them. Decrypted pins stay in a module store that is cleared on lock and unlock, never in Redux. The document has a version that rises with every save, and each device keeps the highest one it has seen in `localStorage`. If the blob is missing, older than that or does not decrypt, the client **fails closed**: it trusts nobody and shares nothing until the user repairs it (`ContactsRepair`, `repairContacts`). A new device can't tell that a document is old.
- **"They don't match"** saves the fingerprint as `rejected` instead of saving nothing. The block then follows the user to every device, and a later lookup cannot silently trust the same key again.
- **Your own keys** are never pinned. They are compared with the unlocked key ring.

### Shared vaults: create, list and open
*Screens: S1 (`/vaults`), S2 (`/vaults/:vaultId`), S3 (`/vaults/new`) · SECURITY-GUIDE.md: 3.2, 5.6, 6.2 (Vaults), 7.5, 7.6, 8.2*

#### How to use
1. On **Vaults** (S1), tap **New shared vault**.
2. On S3, enter the **Vault name** ("Only people in the vault can see its name"), and pick a **Colour** and an **Icon**. Optionally add people. Tap **Create vault**.
3. S1 groups your vaults: **Personal** (marked "Can't be shared."), **Shared vaults**, and one section per family. Each row shows the colour, item count, number of people, and your permission. Managers also see **Removal not finished** when a key change is pending, or when the member list still has someone the server no longer counts.
4. Open a vault (S2) to see its **Items** and **People**. On large screens they are side by side.
5. Managers can rename the vault from **Vault actions → Rename**. They can delete it with **Delete vault**, which asks you to type the vault's name (or "delete" if it has no name). The app then returns to S1 with "Vault deleted.".
6. If a vault fails its security checks, S1 lists it as **Vault that can't be opened**. S2 then shows only the warning (for example "The server sent an older version of this vault…" or "The server gives you different access to this vault than its member list…").

#### How it works behind
- **Client (S3):** generates the vault ID and a random 256-bit VK (version 1). It encrypts the metadata `{name, icon, colour, type: "shared", owner: userId}` under VK with AAD `fam/v1/meta/{vaultId}/1`. It encrypts the roster (only the creator: `manage` plus their own fingerprint, signed by the creator) with AAD `fam/v1/roster/{vaultId}/1/1`. It wraps VK under the creator's AK with AAD `fam/v1/vk/{vaultId}/1/{userId}`. Everything is padded to 256 bytes.
- **API:** `POST /vaults { id, type, encryptedMetadata, encryptedRoster, rosterVersion: 1, ownVaultKey }` (auth key) returns 201. An existing ID returns 409, also when another request takes it first. The validator accepts only `Shared` or `Family`, metadata up to 4 KiB, and a 73-byte own key. The creator gets a `Manage`/`Active` row with `WrapType = AccountKey`.
- **Other endpoints:**
  - `GET /vaults` adds `memberCount` and `rowVersion`.
  - `GET /vaults/{id}` and `GET /vaults/{id}/members` need View.
  - `PUT /vaults/{id}/metadata` needs Manage and a row version. A stale row version returns 409. A `keyVersion` other than the current one returns 400.
  - `DELETE /vaults/{id}` needs Manage. The database cascades to members, folders, items, revisions and favorites.
- **Personal vaults can't be shared:** `ApplicationDbContext.SaveChanges` throws if a `VaultMember` row is added to a personal vault for anyone but its owner. This covers every endpoint. Only the owner can delete a personal vault.
- **Integrity checks on every load** (`hooks/useVaultSummaries`), applied the same way in the drawer, item list, S1 and S2:
  - The decrypted `type`/`owner` must match the plaintext columns. Otherwise the server could present a shared vault as your personal one.
  - The server's member list is compared with the roster. Extra users or different permissions are flagged in red.
  - The roster's signature is checked (`checkRoster` in `crypto/roster.ts`): it must come from a manager of the last roster this client accepted. Otherwise the vault stays closed as `rosterRefused`.
  - The highest `RosterVersion` and `CurrentKeyVersion` seen are remembered, and a lower one is rejected as a rollback. They are also saved in the encrypted contacts (`vaults` section, `rememberKnownVaults`) with a hash of the vault key, a hash of the roster and the managers' fingerprints, so this works across sessions and devices. A missing or older contacts document is refused (see [pinned contacts](#public-keys-fingerprints-and-pinned-contacts)); only a new device can't tell that it is older.
  - Another key for a version already known blocks the vault too ("The server sent a different key for this vault…").
- **Item counts** are counted on the client from the ciphertext list. The server provides none.
- **Audit:** `VaultCreated`, `VaultUpdated`, `VaultDeleted`. The details hold only the vault type.

### Invite, accept and confirm vault members
*Screens: S5 (`/vaults/:vaultId/invite`), S1, S2, S3 · SECURITY-GUIDE.md: 5.3, 5.5, 6.2 (VaultMembers), 7.6, 8.1*

#### How to use
1. **Manager:** on S2 tap **Add person** (S5). Enter the person's exact account **Email** and tap **Find**.
   - **No account:** "No FamilyPass account uses this email."
   - **Not compared yet:** choose **Compare fingerprints**, read the numbers together, and tap **Mark as verified**. **Send invitation** stays off until then.
   - **Changed or rejected fingerprint:** you are blocked until you compare again.
2. Choose a **Permission** (**Can view**, **Can edit**, **Manage**) and **Access ends** (Never, After 1 day, After 1 week, After 30 days, On a date). Tap **Send invitation**. On S2 the person shows "Waiting for {name} to accept", with **Cancel**.
3. **Invitee:** receives an email and sees "{name} invited you to a shared vault" under **Invitations** on S1. The vault name stays hidden until they have the key. Tap **Accept** or **Decline** within 7 days. After that the invitation is gone, and a manager has to send a new one. After accepting, the row shows **Waiting for key**, without a time limit.
4. **Any manager's device**, at its next unlock or vault reload, delivers the key automatically. The invitee gets an email "You now have access to a shared vault" and sees the vault.
5. **The first time someone shares with you**, the vault shows "Were you expecting this vault?" with the person's name and email. Choose **Compare fingerprints** (safest: the name and email come from the server), **Accept** if you expected it, or **Not now** to leave it closed. You are asked again only if a vault you already use gets a new key from someone who wasn't one of its managers.
6. If the person's keys changed since you last saw them, the vault stays closed until you compare fingerprints again.
7. A person the server lists but no manager added shows in red: "Not added by a manager. They won't get the key." Someone a manager removed, but the server lists again, shows "A manager removed them, but the server still lists them. They won't get the key."

#### How it works behind
- **Invite (client):** looks up the person, requires a compared fingerprint, and adds `{userId, permission, fingerprint, expiresAt?}` to the roster and takes them off its `removed` list. It signs the roster and re-encrypts it with `rosterVersion + 1` (AAD `fam/v1/roster/{vaultId}/{vkVersion}/{rosterVersion}`).
- **API:**
  - `POST /vaults/{id}/members { userId, permission, expiresAt?, encryptedRoster, rosterVersion }` needs Manage. The roster version must be exactly current + 1, otherwise 409. A personal vault, an unknown user, an existing member, or an access end in the past returns 400. The new row has status `Invited`.
  - `POST …/members/me/accept` moves `Invited` to `PendingKey`. `DELETE …/members/me` while invited is a decline. An invitation older than 7 days (`VaultErrors.InvitationLifetimeDays`) is no longer listed for the invitee and can't be accepted (404). `VaultAccessExpiryJob` deletes it.
  - `DELETE …/members/{userId}` while invited cancels the invitation and requires the roster without the person, who moves to its `removed` list. The client then changes the vault key, as after a removal.
  - `PUT /vaults/{id}/roster { encryptedRoster, rosterVersion }` needs Manage and saves only the roster. The version must be exactly current + 1, otherwise 409. A personal vault returns 400. Audit `VaultRosterUpdated`.
  - `GET …/members?status=PendingKey` is Manage-only and includes each member's public keys and self-signature.
- **Confirm (manager's client, `useVaultKeyDelivery` in AppShell):** for each `PendingKey` member, it looks up their keys (self-signature, pins; nobody is pinned here) and requires the roster to list them **with the same fingerprint**. It then seals `vaultId(16, RFC 4122) ‖ version(4, BE) ‖ VK(32)` with `crypto_box_seal` (100 bytes). It signs `fam/v1/sig/grant/{vaultId}/{version}/{recipientId}/{hex(recipientEncPub)}/{hex(BLAKE2b-256(sealed))}` with Ed25519.
- **Confirm (API):** `PUT …/members/{userId}/key` needs Manage. The member must be `PendingKey` and `keyVersion` must equal `CurrentKeyVersion`. The server verifies the grant signature with the caller's signing key and the recipient's encryption key, then stores `SealedBox`, `GrantedByUserId` and `GrantSignature`, and sets the member `Active`.
- **Recipient's client** (`acceptGrant`, `openVerifiedGrant`), every time it meets a sealed key, whatever the key ring already holds:
  - refuses a personal vault, a granter whose fingerprint changed or was rejected, and a signature that doesn't verify with the granter's key;
  - refuses versions lower than the recorded ones;
  - opens the box inside the key ring and checks the vault ID and version, the metadata, and the roster: it is signed by a manager, the user is listed, and the granter is a `manage` entry with the signing key's fingerprint;
  - refuses another key for a version whose key it already knows, and keeps the old one;
  - asks the user when the granter was never pinned, or when a known vault gets a new key from someone who wasn't a recorded manager.

  Only then does the key enter the key ring. The client re-wraps VK under its own AK and sends `PUT …/members/me/key` (73 bytes). The server stores `AccountKey` and clears the grant fields. If saving that copy fails, all checks run again at the next vault load. A key that fails any check is wiped and the vault stays closed, with the reason (`grantOutcomes`).
- **Why the roster matters:** the server cannot write the roster (it has no VK). A row the server injects for a real, pinned user is therefore never confirmed. Server-side signature checks are only a sanity check. Clients never rely on them.
- **Emails and audit:** "You were invited to a shared vault" and "You now have access to a shared vault". Audit `VaultMemberInvited`, `VaultInvitationAccepted`, `VaultInvitationDeclined`, `VaultInvitationCancelled`, `VaultInvitationExpired`, `VaultMemberConfirmed`. After a decline or an expired invitation, the next manager's app that loads the vault moves the person to `removed` (`recordDepartures`) and shows **Finish removing**.

### Vault permissions and access expiry
*Screens: S2, S5 · SECURITY-GUIDE.md: 3.3, 3.4, 7.6, 7.8, 8.1*

#### How to use
1. **Manager:** on S2, each person's row has a **Permission of {name}** select (Can view / Can edit / Manage). Pick a new value. The app shows "Access changed.".
2. To set or change an end date, tap the row's **No end date** / **Until {date}** button. In "When does {name}'s access end?" choose Never, After 1 day, After 1 week, After 30 days or On a date, then **Save**.
3. When a vault with other people has only one manager, a banner nudges: "This vault has only one manager… Make someone else a manager too."
4. The last enduring manager cannot step down or get an end date while others remain: "You're the only manager. Make someone else a manager first."
5. **The owner of a shared vault** always manages it. Their row shows only a chip: nobody can change their permission, set an end date or remove them.
6. **View/Edit members** see only their own permission chip. They get no selects, no **Remove** and no **Add person**.
7. When an end date passes, the person loses access at once. The managers get an email ("Someone's access to a shared vault ended") and then finish the key change.

#### How it works behind
- **API:** `PUT /vaults/{id}/members/{userId} { permission, expiresAt?, encryptedRoster, rosterVersion }` needs Manage and the auth key. The permission, the access end and the new roster (which records the new permission and access end) are saved together. The roster version must be exactly +1, otherwise 409. An end date in the past returns 400. The owner of a personal or shared vault must stay a manager without an end date, else 400.
- **Last-manager rule** (`VaultRosters.WouldLoseLastManagerAsync`): a vault with other unexpired people must keep at least one **enduring manager**: `Manage`, `Active` and no end date. For family vaults this applies even when nobody else is in the vault. The client mirrors the rule (`accessChangeProblem`) to explain it before sending.
- **Expiry on every request:** `IVaultAccessService` treats a row with `ExpiresAt <= now` as absent. The person gets 404 on the next request, even before any clean-up.
- **Background job:** `VaultAccessExpiryJob`, run every 5 minutes by `VaultAccessExpiryHostedService`, with no user and no auth key (allowed by 7.16). For each expired row it:
  - deletes the row;
  - deletes the person's favorites in that vault;
  - writes `VaultMemberExpired` with no actor;
  - emails the vault's active managers;
  - sets `RotationPending` **only if the person was `Active`**. An invited person never had the key, so no rotation is needed.

  It also deletes invitations that nobody answered for 7 days, writes `VaultInvitationExpired` with no actor, and sends no email.
- **View vs Edit is server-enforced, not cryptographic** (3.4). A View member holds VK and could encrypt data, so every write endpoint calls `RequireEdit`/`RequireManage` and returns 403. After a downgrade, the next edit fails with 403.
- **Roster check on other clients:** if the server changed a permission without a manager's roster, other members' clients flag it ("This permission isn't the one a manager set.").
- **Audit:** `VaultMemberUpdated` (user, permission, end date), `VaultMemberExpired`, `VaultInvitationExpired`.

### Remove member, leave vault and key rotation
*Screens: S2, S8 (`/vaults/:vaultId/removed/:userId`), F3/F6 banners · SECURITY-GUIDE.md: 7.7, 7.8, 8.1*

#### How to use
1. **Manager removes someone:** on S2 tap **Remove** on their row. Confirm "Remove {name}? They lose access at once. Your device then gives the vault a new key…".
2. A dialog that can't be closed shows "Changing the vault key", "Re-encrypting N items".
3. S8 ("After removing someone") then says "{name} had access to these N items. Change these passwords at the actual services." It lists the items (with **Open website** and an **In the trash** marker). Tap **Done**. The list exists only in memory. After a reload or lock it says "This list is no longer available".
4. **Member leaves:** in the **Vault** section of S2 tap **Leave** and confirm. The last enduring manager of a family vault can't leave: "You're the only manager, and a family vault always needs one…".
   **The owner of a shared vault** gets "Hand over "{name}" and leave?" instead. They pick the **New owner** from the other managers without an end date and tap **Hand over and leave**. If there is nobody to pick, the dialog says to make someone a manager first or delete the vault. The new owner gets an email.
5. If the key change didn't happen yet (someone left, expired, declined an invitation, or a removal stopped halfway), S2 shows a banner. Managers see **Finish removing**. It first shows "Will get the new key: …" and "Will lose access: …", and starts after **Change the key**. Members read "The vault gets a new key as soon as a manager finishes it." S1 shows **Removal not finished** to managers.
6. If the rotation finds a problem it stops. Examples: "Stopped: {name} is listed by the server but wasn't added by a manager…", "Stopped: the server still lists {name}, although they were removed or their access ended…" and "Stopped: the server sent an older version of this vault…". No new key is sent.
   If your app has never seen the keys of someone who would get the new key, it asks: **Compare fingerprints**, keep them, or remove them. If their fingerprint changed, you can compare or remove them. The owner of a shared vault can't be removed, so for them that choice is missing. **Rotate all keys** asks the same.
7. If anything in the vault can't be opened, the key isn't changed and nothing in the vault is touched. "The vault key wasn't changed" lists what is damaged, with a link and a way to solve each one: items, items in the trash, older versions and folder names. There is no way to continue without solving them. The vault keeps working, and the banner stays until the key is changed.
8. After a key change, the app reads the vault again. If that doesn't show the new key, it says "The server said the new key was saved, but reading the vault again didn't confirm it…" instead of finishing.

#### How it works behind
- **Removal API:** `DELETE /vaults/{id}/members/{userId}` needs Manage. The client sends the roster with the person moved to `removed` (`removeFromVault`). The roster is optional: after a 409 the client repeats the removal without it, and the rotation brings it. `DELETE /vaults/{id}/members/me` is leave. Both use `VaultMemberRemoval`:
  - the row is deleted at once;
  - the person's favorites in the vault are deleted;
  - an audit entry is written: `VaultMemberRemoved` or `VaultLeft`;
  - the other active managers get an email ("Someone left a shared vault");
  - `RotationPending` is set only if the person was `Active`. The client changes the key after every removal, whatever the status.
- **Unfinished removals (client):** `hasUnfinishedRemoval` and `peopleLosingAccess` compare the roster with the server's list, so the banner shows even when `RotationPending` is false. `previewRemoval` prepares the names for the confirmation. `recordDepartures` moves people the server no longer lists to `removed`, from `useVaultKeyDelivery` and S2.
- **Removal rules:** a manager can't remove themselves (use leave). Nobody can leave a personal vault, and nobody can remove the owner of a shared vault (400).
- **Handing over a shared vault:** the owner's `DELETE /vaults/{id}/members/me` needs a body `{ newOwnerUserId, encryptedMetadata, keyVersion, rowVersion }`, else 400, also when nobody else is in the vault. Only the owner may send it.
  - The client offers the managers that both the server and the roster list without an end date (`handOverCandidates`), and encrypts the metadata with the new `owner` (`buildHandOver`).
  - The server checks that the new owner is an `Active` manager without an end date. A stale row version or key version returns 409.
  - `OwnerUserId`, the metadata and the removal are saved together. Leaving or removing someone always writes a shared vault's row, so two requests at the same moment can't leave it with an owner who isn't in it: the second one gets 409.
  - The new owner gets the email `VaultOwnershipReceived`. Audit: `VaultOwnershipTransferred` (59) and `VaultLeft`.
- **Rotation (client, `features/VaultRotation`, main thread):**
  1. `GET /vaults/{id}/rotation` (Manage) returns every item (trash included) with all revisions, the folders, metadata, roster and members in one read.
  2. The client generates VK n+1. Every item gets a **new IK**. The payload and every revision are re-encrypted with AAD `fam/v1/item/{itemId}/{revision}`. Each IK is wrapped with `fam/v1/ik/{vaultId}/{itemId}/{n+1}`.
  3. Folder names, metadata and the roster (removed people move to its `removed` list, and you sign it) are re-encrypted.
  4. The new VK is wrapped for each `Active` member: your own copy under AK, the others sealed and signed as in the vault invite flow.
  5. The client stops if the server lists someone the roster lacks, someone who was removed or whose access end passed, or key holders other than the ones confirmed in **Finish removing** (`memberListStop`). It also stops if a key holder's fingerprint doesn't match the roster or your pins, when a personal vault lists anyone else, or when the roster's signature is refused. For a key holder without a pin, or with a changed one, the stop carries a question; `rotateWithQuestions` asks it, applies the answer and starts again.
  6. `findDamage` opens every blob before a new key exists. If one doesn't open (damaged, or not under the current key version), the rotation stops with the reason `damaged` and a `VaultDamage`: the affected items, folders and vault details. `DamagedVaultDialog` shows them, using `damageLines`. A payload that opens but has an unknown format is carried over as it is.
  7. Before building, `openRememberedState` stops on an older state or another key than the devices remember. **Rotate all keys** does the same for every vault. After the server's answer, `confirmRotation` reads the vault again (up to 3 times) and `saveKnownVaults` records the new versions and key hash.
- **`POST /vaults/{id}/rotate`** (Manage). It accepts up to 20 MiB, and a request that may be over 1 MiB is handled as a large request. In one transaction it checks that:
  - `expectedKeyVersion` is current and `newKeyVersion` is current + 1;
  - the roster version is exactly +1;
  - there is exactly one copy per `Active` member, with own = 73-byte AccountKey and others = 100-byte SealedBox with a grant signature that verifies;
  - every item has exactly one entry at its **current revision**, with exactly its revisions;
  - every folder appears exactly once.
  
  Expired rows are dropped in the same transaction. Members still waiting for the key get `KeyVersion = n+1`. The server bumps `CurrentKeyVersion` and clears `RotationPending`. A completeness or concurrency failure returns 409, and the client re-reads and rebuilds, up to 3 tries. A bad signature returns 400.
- **Old keys:** every client wipes the earlier vault key and item keys once it has the new version, and loads the vault's items and folders again.
- **Why a new IK per item:** a removed person may have cached old IKs. Re-wrapping the old IKs would leave those IKs valid.
- **Limit:** crypto cannot make someone forget a password. S8 exists for that reason. Until the rotation, data is only as safe as the old key.
- **Audit:** `VaultKeyRotated` (new version, item count, member count).
- **Email:** after a complete rotation, every other active member gets "A shared vault got a new key" (who rotated it and when). The manager who rotated and removed members get none.

### Share (move) and copy items
*Screens: S4 (`/items/:itemId/share`), V3 item menu · SECURITY-GUIDE.md: 3.3, 7.9*

#### How to use
1. Open an item (V3) and use the item menu:
   - **Share** for items in My vault.
   - **Move to another vault** for items in a shared or family vault where you have Manage.
   - **Copy to another vault** for everyone.
2. **Share/Move (S4, "Share item"):** "Pick where "{title}" should live. Everyone in that vault will see it." The list shows vaults where you can add items, with their audience ("Only you", "N people"). Pick one and tap **Move**. The screen explains: "Moving gives the item a new key… Its history stays behind."
3. Tap **New shared vault** to create one in S3 (and invite people there). You come back with it selected.
4. If the target is waiting for a key change, a note explains that the item uses the current key until a manager finishes it. Moving is still allowed.
5. **Stop sharing:** move the item back to My vault.
6. **Copy:** a member without Manage sees S4 in copy mode: "Only a manager of this vault can move items out of it. You can copy it instead." Pick a vault and tap **Copy**. The copy is independent.
7. Items in the trash must be restored before moving.

#### How it works behind
- **Move (client):** always re-keys. It generates a new IK, re-encrypts the payload at the **next revision** (AAD `fam/v1/item/{itemId}/{revision+1}`), and wraps the IK under the target VK with `fam/v1/ik/{targetVaultId}/{itemId}/{vkVersion}`. People in the old vault knew the old IK, so re-wrapping it would not take the item away from them.
- **API:** `POST /items/{id}/move { targetVaultId, folderId?, encryptedItemKey, itemKeyVaultKeyVersion, encryptedPayload, revision }` (auth key).
- **Order of checks:**
  - **Manage on the source** comes first. A View or Edit member gets 403 before anything about the target is looked at. A non-member gets 404.
  - **Edit on the target** comes next. A non-member of the target gets 404.
  - Then: same vault returns 400, trashed item 400, wrong target key version 400, a folder outside the target 400, and a stale `revision` 409, so an edit made meanwhile is not silently lost.
- **Atomic update:** the server changes `VaultId`, `FolderId`, key, payload and `Revision + 1`, **deletes all revisions**, and deletes favorites of users who aren't members of the target. The mover keeps theirs if they are a member.
- **Why history is dropped:** old versions should not follow the item to a new audience (7.9).
- **Copy:** uses the normal create endpoint `POST /vaults/{targetVaultId}/items` (Edit on the target), with a new item ID and a new IK. Copying gives a member nothing they couldn't already read, which is why any member may do it.
- **Target folder:** always the top level for now. The API supports `folderId`, but the picker offers no folder.
- **Audit:** `ItemMoved` with `FromVaultId` and `ToVaultId`.

### Families: create and list
*Screens: F1 (`/families`), F2 (`/families/new`), F3 (`/families/:familyId`) · SECURITY-GUIDE.md: 3.1, 3.3, 3.4, 6.1, 6.2 (Families, FamilyMembers), 7.5*

#### How to use
1. Go to **Families** (F1). Tap **Create a family** (or **Create family**).
2. On F2 ("Create a family"), enter the **Family name**. The hint says: "Everyone you invite sees this name, so it isn't encrypted." A note explains that a "Family" vault is created with you as its manager, and that joining a family opens no vault. Tap **Create**.
3. You land on F3 with tabs **Vaults**, **Members**, **Activity**, **Settings**. The Vaults tab lists the family vaults you are in, starting with "Family".
4. F1 shows a card per family: name, your role (**Owner**, **Admin**, **Member**), member count, and "N vaults you're in".
5. On **Vaults** (S1), family vaults are grouped under each family's name, with a **Family page** link.
6. If the "Family" vault couldn't be created, F3 says so: "The family was created, but its "Family" vault couldn't be."

#### How it works behind
- **A family has no key.** It is an administrative boundary only: who may invite and who may create family vaults. Belonging to a family never opens a vault. Only vault membership (holding VK) does.
- **API:**
  - `POST /families { name }` (auth key) creates the family with the caller as `Owner`/`Accepted`. The name is 1–100 characters, plaintext.
  - `GET /families` lists the families where the caller is `Accepted`.
  - `GET /families/{id}` returns 404 to non-members.
  - `POST /vaults { type: Family, familyId, … }` requires family Owner/Admin: a plain member gets 403, an outsider 404. The creator becomes `Manage`.
  - `GET /vaults?familyId=` returns 404 to non-members.
- **Authorization:** `IFamilyAccessService` works like the vault one. It returns null (404) for anyone who isn't an accepted member and throws 403 for a role that is too low.
- **Default vault (client):** after the family exists, F2 builds a vault exactly like S3. The metadata is `{name: "Family", type: "family", owner: familyId}`, the roster has the creator as `manage`, and VK is wrapped under the creator's AK.
- **Stored:**
  - `Families`: `Name` in plaintext, because invitations need to show it (6.1).
  - `FamilyMembers`: PK `(FamilyId, UserId)`, with `Role` and `Status`. A filtered unique index allows one `Owner` per family.
  - Migration `AddFamilies` also adds the foreign key `Vaults.OwnerFamilyId → Families` (restrict).
- **What the server sees:** family names, members and roles are plaintext. Vault names, rosters and items stay encrypted.
- **Integrity:** F3 and S1 group the vault list the client already verified by `ownerFamilyId`. They don't call `GET /vaults?familyId=`, so the shared-vault checks (including `type: family` and `owner: familyId`) apply to the same list.
- **Audit:** `FamilyCreated`.

### Family invitations
*Screens: F5 (`/families/:familyId/invite`), F9 (`/families/invitations`), F1, A4 · SECURITY-GUIDE.md: 6.2 (FamilyInvitations), 7.6, 8.1*

#### How to use
1. **Owner/Admin:** on F3 tap **Invite people** (F5, "Invite to family").
   - Enter the **Email address**. The person doesn't need an account yet.
   - Pick the **Role**: Member or Admin.
   - Optionally, under **Add to vaults after they join**, tick family vaults you manage and a **Permission in {vault}** for each.
   - Tap **Send invitation**. The note says that accepting needs a confirmed email equal to this one, and that the link works for 7 days.
2. **Invitee:** opens **View invitation** in the email (F9, "Family invitation").
   - Signed out: **Sign in** (returns to the link), or **Create an account**. After registering, they confirm their email and open the link again.
   - Signed in and unlocked: they see "{name} invited you to join as {role}" and how many vaults are planned. They tap **Join** or **Decline**.
3. Invitees with an account also see the invitation on F1 under **Invitations** ("{name} invited you to {family}") with **Join**/**Decline**.
4. With a different or unconfirmed email, F9 explains: "This invitation was sent to another email address…" or "Confirm your email address first…".
5. After the person joins, the inviter's app shows "1 person joined your family and waits for access to vaults" at its next unlock. **Review** opens the vault list, which names the person, the vaults and the permissions. The inviter compares fingerprints and then clicks **Give access**. Nothing is sent before that. If the plan isn't saved in the inviter's contacts, or the server's answer differs from it, the inviter chooses the vaults again. The person must still accept each vault invitation.
6. Owner/Admin can **Resend** or **Cancel** pending invitations on the Members tab. An invitation disappears there once it can't be accepted any more: when it is answered or cancelled, or after 7 days. To invite the person later, send a new one.

#### How it works behind
- **Token:** 32 random bytes, base64url, sent **only in the email link**. The table `FamilyInvitations` stores just `TokenHash` = SHA-256 of the bytes. A database copy cannot open invitations.
- **Tokens stay out of API paths.** Request logs record paths, never query strings. So the preview is `GET /families/invitations/preview?token=` (any signed-in user holding the token). The emailed link is `/families/invitations#token=…`; the page removes the token from the address, so it must be opened from the email again after a refresh.
- **API:**
  - `POST /families/{id}/invitations { email, role: Admin|Member, plannedVaults }` needs Owner/Admin and the auth key. It uses the `lookup` rate limit (per user). It expires in 7 days. A new invitation to the same address revokes the open one. Planned vaults must be this family's vaults that the inviter actively manages (at most 20).
  - `GET /families/{id}/invitations` and `DELETE /families/{id}/invitations/{invitationId}` (revoke) need Owner/Admin.
  - `GET /families/invitations?status=pending` returns invitations to the caller's **confirmed** email only.
  - `POST /families/invitations/{id}/accept` and `/decline` (auth key) take the invitation **ID**, not the token. What authorizes the answer is the check that the caller's email is **confirmed and equal** to the invited one. The token only helps find the invitation. Expired, revoked, already answered or replaced invitations are refused. Accepting creates a `FamilyMember` row (`Accepted`) with the invited role.
- **Key lookup:** `GET /users/{id}/keys` now also serves accepted co-members of a family.
- **Planned vaults:** `GET /families/invitations/sent` returns the caller's accepted invitations from the last 30 days. `usePlannedInvites` lists what is still to send (only vaults of that family), and `PlannedInvites` on S1 asks the user, because the server names the person, the vaults and the permissions. When the invitation is sent, `saveInvitationPlan` keeps the email, vaults and permissions in the encrypted contacts (`plans` section, latest 100). `pendingPlannedInvites` offers only what matches them. **Give access** appears once the fingerprint is compared, and `sendPlannedInvites` runs the vault invite flow. `buildInvite` refuses a personal vault, and `deliverPendingKeys` never delivers its key. The server never adds anyone to a vault by itself.
- **Clean-up:** `FamilyInvitationCleanupJob` deletes declined, revoked, replaced and expired invitations once a day, with the invited email address. An accepted one goes 30 days after it was accepted, when its planned vaults are no longer offered. An answer that arrives while an invitation is being deleted is refused like an expired one.
- **Emails:** the invitation; `FamilyInvitationAccepted`/`Declined` to the inviter; `AddedToFamily` to the new member.
- **Audit:** `FamilyInvitationSent`, `FamilyInvitationRevoked`, `FamilyInvitationAccepted`, `FamilyInvitationDeclined`.

### Family members, roles and ownership
*Screens: F4 (`/families/:familyId/members`), F8 (ownership transfer) · SECURITY-GUIDE.md: 3.4, 7.7, 8.1*

#### How to use
1. On F3 open the **Members** tab (F4, "Family members"). Everyone sees the list. Each row shows a role chip, and either "In N of your family vaults" or "In none of your family vaults".
2. **Owner/Admin:** use **Role of {name}** to switch between Admin and Member. The Owner's role can't be changed here.
3. To remove someone, use **Actions for {name} → Remove from family**. The dialog "Remove {name} from the family?" lists the family vaults they also leave. It explains that each vault gets a new key, done by your device for the vaults you manage, and that shared vaults they own are not affected.
4. After removal, your device rotates the vaults you manage. A snackbar links to an S8 report per vault ("These vaults got new keys…"). Other vaults show **Finish now** / "Finish the key change" to their managers.
5. **Add to vaults** invites a member into family vaults you manage, using the vault invite flow.
6. Pending invitations are listed with **Resend** and **Cancel**.
7. **Owner:** on the Settings tab (F8), **Transfer ownership** → **New owner** → **Transfer** → confirm → "Confirm it's you" (enter your **login password**). You become an Admin.

#### How it works behind
- **API:**
  - `GET /families/{id}/members` (any accepted member) returns accepted members with role and join date. It includes the family vault IDs each member is in, but **only vaults the caller is in**, so it reveals no other vault memberships.
  - `PUT /families/{id}/members/{userId} { role }` needs Owner/Admin. Only Admin or Member can be assigned. The Owner's row is refused.
  - `DELETE /families/{id}/members/{userId}` needs Owner/Admin. It refuses the Owner and yourself (leaving is in *Family settings, leave and delete*).
  - `POST /families/{id}/transfer-ownership { newOwnerId }` is Owner-only, with `[RequiresStepUp]` and the auth key. The new owner must be an accepted member.
- **Removal is one transaction.** For every vault of that family the person is in, `VaultMemberRemoval` runs: the row is deleted, the vault is flagged `RotationPending` if they held the key, their favorites in it are deleted, and the managers are audited and emailed. Then the `FamilyMember` row is deleted. Shared vaults are untouched, because they are not family property (7.7). The removal is refused if it would leave a family vault without an enduring manager. The response lists the affected vault IDs, and the client rotates those it manages (`vaultsToRotate`), after recording the removal in each roster, and passes the removed person's ID so the rotation stops if the server still lists them.
- **Transfer:** the old owner becomes Admin and the new one Owner, in one transaction with two saves, because the filtered unique index allows only one Owner at a time. Step-up means the login password was re-entered within the configured window (the dialog says 5 minutes), on top of the auth key.
- **Roles are administrative only.** Changing a role never grants or removes vault access.
- **Emails:** `RemovedFromFamily` to the removed person; `FamilyOwnershipGiven` and `FamilyOwnershipReceived`.
- **Audit:** `FamilyMemberRoleChanged`, `FamilyMemberRemoved`, `FamilyOwnershipTransferred`, plus `VaultMemberRemoved` per vault.

### Family vaults
*Screens: F3, F6 (S2 for a family vault), S3, S5 · SECURITY-GUIDE.md: 3.2, 3.3, 3.4, 7.5, 7.6, 7.13, 8.1*

#### How to use
1. **Owner/Admin:** on F3's Vaults tab tap **New family vault** ("New vault in {family}"). The S3 form opens and asks you to "Pick the family members who should have access". Name it (e.g. "Parents only"), pick people from **Family members**, and create it. You become its manager.
2. **Add someone later (F6):** a family vault's page is S2 with family features. Under **Add from {family}**, chips list family members not yet in the vault. Tap one to open S5 with that person preselected. S5 for a family vault picks from the family, not by email. People invited to the family who haven't joined are listed as "{email}: can be added after joining the family".
3. A lone manager sees "You're this vault's only manager… Add another family member and make them a manager". There is a **Make {name} a manager** button for a current key holder.
4. The last manager can't leave or step down: "You're the only manager, and a family vault always needs one."
5. Being Owner or Admin does **not** show you family vaults you are not a member of.

#### How it works behind
- **Creation:** `POST /vaults { type: Family, familyId, … }`. The family's Owner/Admin may create, a plain member gets 403, an outsider 404. The client builds metadata `{type: "family", owner: familyId}` and a roster with the creator as `manage`, as in 7.5. Each person is compared when picked, and then invited with the vault invite flow.
- **Only family members:** `POST /vaults/{id}/members` for a family vault requires the invitee to be an **accepted** member of that family. Otherwise it returns 400 with "Only members of the family can be added to a family vault." (key `UserId`). This is server-enforced (8.1).
- **Always a manager:** `WouldLoseLastManagerAsync(…, keepOneManager: true)` is used for family vaults in leave, remove and permission change. The last enduring manager can't go even when nobody else is in the vault, because the vault belongs to the family, not to that person. Removing someone from the family and leaving the family are refused for the same reason.
- **No admin read path:** a family role never grants vault access. `GET /vaults/{id}` returns 404 to an Admin who isn't a member (tested). Cryptography enforces this too: the Admin has no copy of the VK, and the server cannot create one.
- **Make manager:** the vault permission change (`PUT /vaults/{id}/members/{userId}` with the updated roster).
- **Key substitution defence** is the same as for shared vaults: compared fingerprints, pins, and the signed roster checked before any key is sealed.
- **Lost master password (7.13):** a vault whose only manager forgets their password can no longer be managed. The two-manager nudge exists for this reason.


### Family settings, leave and delete
*Screens: F8 · SECURITY-GUIDE.md: 3.4, 6.1, 7.7, 7.15*

#### How to use
1. Open **Families**, pick a family and open its **Settings** tab (`/families/{id}/settings`). The page shows only the sections that fit your role.
2. **Rename** (Owner or Admin): under **Family name**, edit the name and click **Save**. The page reminds you: "The family name isn't encrypted: the server and everyone in the family can see it." A Member sees the name as read-only text.
3. **Transfer ownership** (Owner only): under **Transfer ownership**, pick a **New owner** from the accepted members and click **Transfer**. Confirm the dialog, then enter your **login password** in "Confirm it's you" (step-up). You become an Admin.
4. **Leave** (Admin or Member): click **Leave**, then confirm. You lose access to every family vault at once and land on the families list with "You left the family". If you are the only manager of a family vault, the page lists those vaults under "Vaults to handle first". Make someone else a manager of each, then leave. The Owner's **Leave** button is disabled: "Transfer the ownership before leaving."
5. **Delete** (Owner only): click **Delete**, type the family name, then click **Delete family**. If the family still has vaults, the page lists them ("Their managers delete them first"). A vault you aren't in shows as "A family vault you aren't in", because only its members can decrypt its name.

#### How it works behind
- **API:**
  - `PUT /families/{id}` with `{ name, rowVersion }`. Owner or Admin only, else 403. A non-member gets 404. The name is trimmed and may be at most 100 characters. A stale `rowVersion` returns 409 with the current family.
  - `DELETE /families/{id}/members/me` (leave).
  - `DELETE /families/{id}` (Owner only).
  - `POST /families/{id}/transfer-ownership`. It is marked `[RequiresStepUp]`: the access token must carry a `step_up_at` claim no older than 5 minutes (`JwtConfig.StepUpMinutes`), obtained via `POST /auth/step-up`.
  - All four are commands, so each needs `X-Auth-Key`.
- **Leave rules (server):**
  - The Owner gets 409, with no vault list.
  - `FamilyDeparture.BlockingVaultsAsync` finds the family vaults where the caller is the last permanent, active `Manage` member. If any exist, the answer is 409 with `result.vaultIds`.
  - Otherwise `VaultMemberRemoval` runs for every family vault. It deletes the `VaultMember` row, sets `Vaults.RotationPending = 1` if the person held the key, removes their favorites in that vault, writes one `VaultLeft` audit entry per vault, and emails the vault's other managers.
  - The `FamilyMember` row is then deleted and `FamilyLeft` is audited.
  - Everything is saved in a single `SaveChanges`, so it all happens or nothing does.
  - Shared vaults are not touched. The remaining managers rotate the vault keys later. The leaver's device does no rotation.
- **Delete rules (server):**
  - The server returns 409 with the IDs of every vault whose `OwnerFamilyId` is this family. The server cannot delete those vaults itself: only their managers hold the keys.
  - Otherwise it deletes the family, its members and its invitations in one save.
  - If a vault is created between the check and the delete, the foreign key refuses the delete and the server returns the same 409.
- **What the server sees:** the family name in plaintext (6.1).
- **Audit:** `FamilyRenamed` (47), `FamilyLeft` (48), `FamilyDeleted` (49). Audit entries are keyed by the family ID and survive the family's deletion.
- The Transfer help text says "You'll confirm with your login password", which is what the step-up dialog asks for.

### Security activity and family activity
*Screens: P6, F7 · SECURITY-GUIDE.md: 6.2 (AuditLogs), 8.1*

#### How to use
1. **Your own activity:** go to **Settings → Security activity** (`/settings/activity`). Entries are grouped by day, newest first.
2. Use the filter chips: **All**, **Sign-ins**, **Password and key changes**, **Sharing**.
3. Each entry shows who did what and when. What you did yourself, and sign-in attempts on your account, also show the IP address and the device or browser. For what someone else did, such as inviting you to a vault, you see who and when, but not their IP address or browser. After 90 days the IP address, device and browser are removed; the entry stays for 12 months.
4. Some entries have a **Wasn't you?** link:
   - A new-device sign-in, a failed sign-in, a lock-out, reuse of an old session token or a failed step-up links to **Check your devices**.
   - "A request with the right login password but a wrong master password was refused" links to **Change your login password**.
   - A login password change or reset links to **Change your master password**.
5. Click **Load older** to page back. With no entries, the page says "Nothing here in the last 12 months."
6. **Family activity:** open a family and its **Activity** tab. The chips are **All**, **People**, **Sharing**, **Vaults** and **Items**.
7. Vault and item names are decrypted on your device when you hold the key. Otherwise you see generic labels such as "a family vault" or "an item". When your access to a vault ends, its entries change to "a family vault" at once.

#### How it works behind
- **API:**
  - `GET /account/activity?type=&before=&take=` (P6).
  - `GET /families/{id}/activity?type=&before=&take=` (F7). Accepted family members only; anyone else gets 404.
  - `take` defaults to 50, maximum 100. `type` must be one of that screen's filter groups.
  - These are GET requests, so they need no auth key.
- **Data source:** rows of `AuditLogs`. Every `AuditAction` belongs to exactly one filter group (`ActivityCategories`), and a test fails when a new action isn't placed in one. `AuditCoverageTests` pins which audit actions each command writes.
- **Which entries P6 shows:**
  - entries the caller did;
  - entries targeting the caller's user or one of their sessions;
  - vault membership entries whose details name them as `memberUserId`.

  It excludes another user's `FingerprintMismatch` report about the caller: that report is the other user's activity.
- **Which entries F7 shows:**
  - family-level events;
  - events of the family's current vaults, found by `VaultId` or `DestinationVaultId`. Only the family's own rows are read, so a page is full whenever there are more entries, and `nextBefore` is the time of an entry on the page.
- **Hiding:** an entry about a family vault the caller can't open now (`IVaultAccessService.GetAccessibleAsync`, which checks the expiry on every request) comes back as `hidden`. It keeps only the action, the actor and the time: no target, vault ID, details or subject.
- **Moved items:** `vaultId` is the vault of the move the caller is in. Vault IDs in the stored details are never returned, so the other vault isn't named.
- **IP address and user agent:** returned only in P6, and only for entries whose actor is the caller. A failed sign-in counts as the account's own entry.
- **Paging:** by timestamp. `before` takes the previous page's `nextBefore` and returns strictly older entries. The client drops duplicate IDs.
- **Retention:** daily maintenance jobs remove IP address, user agent and device name after `AuditConfig.RequestInfoRetentionDays` (90) and delete audit rows after `AuditConfig.RetentionMonths` (12).
- **Secrets:** the audit detail types have no key, token or ciphertext properties, and a test enforces this.
- **Limitation:** audit rows carry the vault's ID but no family ID. Once a family vault is deleted, its events no longer match the family and disappear from F7.

### Settings and account (email change)
*Screens: P1, P2 · SECURITY-GUIDE.md: 7.11, 7.16, 8.1*

#### How to use
1. Open **Settings** (`/settings`). It has four groups:
   - **Account and security:** Account, Change master password, Devices and sessions, Security activity, Encryption keys.
   - **Locking:** Lock after, Clear clipboard after.
   - **Your data:** Export, Delete account.
   - **Privacy and terms:** Privacy policy, Terms of use, Licenses.

   A global administrator also sees **This server**, with [Administration](#administration). A **Sign out** button sits at the bottom.
2. **Devices and sessions** shows an orange **Check** chip when another device signed in for the first time in the last 7 days.
3. **Lock after** (1, 5, 15, 30, 60 or 240 minutes) and **Clear clipboard after** (10 seconds to 5 minutes) save as soon as you choose a value.
4. Open **Account** (`/settings/account`).
   - **Name:** edit it (at most 100 characters) and save. People you share with see it.
   - **Email:** type a **New email address** and click **Change email**. Enter your login password in "Confirm it's you". The page then says it is waiting for confirmation. It doesn't say whether the address already has an account; in that case no link arrives. At most 5 changes an hour. Open the link sent to the new address. It opens **Confirm new email**, where you sign in and unlock first if needed, then click **Confirm**. Your old address gets a notice when you request the change. Both addresses get an email when it is confirmed.
   - **Login password:** enter **Current login password**, **New login password** and the confirmation, then click **Change login password**. Your other devices are signed out. This does not touch your vaults.

#### How it works behind
- **API:**
  - `GET /account` returns email, name, `emailConfirmed`, `createdAt` and `pendingEmail`.
  - `PUT /account { name }` needs the auth key. Audited as `AccountUpdated`.
  - `PUT /account/preferences` needs the auth key.
  - `GET /account/sessions?summary=true` returns `hasNewDevice`: a session whose sign-in raised `NewDeviceLogin` less than 7 days ago.
  - `PUT /account/password` is exempt from the auth key (7.16). It revokes every other refresh token.
- **Email change, step 1:** `POST /account/email-change { newEmail }`.
  - Needs `[RequiresStepUp]` (5 minutes) **and** `X-Auth-Key`. The reason: the email is the reset channel for the login password, so someone holding only the login password must not be able to move it.
  - The new address must differ from the current one. If it already has an account, the answer is the same, but its owner gets a notice (`EmailTemplates.EmailChangeToExistingAccount`) instead of a link.
  - The server stores `AspNetUsers.PendingEmail` and `PendingEmailRequestedAt` and audits `EmailChangeRequested`.
  - It emails a link to the new address (`/settings/account/confirm-email#email=…&token=…`) and a notice to the old address.
  - It answers 202.
- **The token:** ASP.NET Identity's change-email token. It is bound to the user, the new address and the security stamp. Its lifetime is Identity's default; the code does not configure it.
- **Email change, step 2:** `POST /account/email-change/confirm { email, token }`. This is a normal command, so it needs the user signed in, unlocked, and sending the auth key.
  - The address must equal the current `PendingEmail`, so only the latest request counts. The token is checked before the address, so a guess doesn't show whether the address has an account.
  - `ChangeEmailAsync` checks the token, sets the email as confirmed and replaces the security stamp. The user name (which is the email) is updated in the same transaction.
  - `PendingEmail` is cleared and `EmailChanged` is audited. The `AccountEmailChanged` email goes to both addresses.
  - Every other session ends at once. The current one is re-bound to the new security stamp and stays signed in.
- **Resemblance check (client):** the login password form cannot compare against the master password, because the app doesn't keep it after unlocking. It runs Argon2id over a few likely spellings of the new login password (as typed, lower case, without trailing digits or symbols) with the stored parameters. It rejects the new password if one of them decrypts `EncryptedAccountKey`. Other spellings are still caught by the reuse check at the next unlock (7.2).
- **Audit:** 50 `EmailChangeRequested`, 51 `EmailChanged`, 52 `AccountUpdated`.

### Change master password and KDF upgrade
*Screens: P3, A5 (silent upgrade on unlock) · SECURITY-GUIDE.md: 5.1, 7.10, 7.12, 8.1*

#### How to use
1. Go to **Settings → Change master password** (`/settings/master-password`).
2. Enter your **Current master password**, a **New master password** and **Confirm new master password**.
3. Optionally enter your **Login password (optional)**. It is used only on this device, to check that the two passwords differ.
4. The checklist must be all green:
   - at least 14 characters, or 4 words;
   - strong enough (Good or Strong); if not, the app says why;
   - different from your current master password;
   - different from your login password, if you entered it;
   - the two new entries match.
5. Tick the acknowledgement that a forgotten master password cannot be recovered.
6. Click **Change master password**. Enter your login password in "Confirm it's you". Wait a few seconds while the new key is created.
7. You see "Your master password was changed." Your vaults and items are unchanged. Other unlocked devices stay unlocked, but need the new password at their next unlock. You also receive an email.
8. If you suspect someone knows your old master password, use the **Rotate all keys** link instead.
9. **Silent upgrade:** you do nothing. When the app's built-in Argon2id cost is higher than what your account stores, the next normal unlock raises it in the background.

#### How it works behind
- **Client (P3), in this order:**
  1. Reload `GET /account/keys`. If the stored `accountKeyVersion` differs from the unlocked key ring's version (the keys were rotated on another device), stop with a conflict message.
  2. Check the current password locally: derive MK with the stored parameters and decrypt `EncryptedAccountKey`.
  3. Step-up.
  4. New 16-byte salt. MK' = Argon2id(new MP, salt, **built-in defaults 128 MiB, 4 passes**). Server parameters are never used for a new wrap.
  5. AK is re-wrapped inside the key ring (XChaCha20-Poly1305, AAD `fam/v1/ak/{userId}/{accountKeyVersion}/mp`, unchanged), so AK never leaves the ring. MK' is wiped afterwards.

  The new password must differ from the current one after NFKC normalization.
- **API:** `PUT /account/keys/master-password` with `{ newSalt, kdfMemoryKiB, kdfIterations, encryptedAccountKey, expectedMasterPasswordVersion }`.
  - Needs `[RequiresStepUp]` and `X-Auth-Key`. The auth key proves knowledge of the current MP. Without it, anyone with the login password could overwrite the only copy of AK.
  - **Validation:** salt of 16 bytes; memory 19–512 MiB, in whole MiB; iterations 2–10; a 73-byte wrapped-key blob.
  - **Concurrency:** if `expectedMasterPasswordVersion` doesn't match, or the `UserKeys` rowversion changed in the meantime, the answer is 409.
  - **Write:** salt, parameters, `EncryptedAccountKey` and `MasterPasswordVersion++` go in one update. The response is `{ masterPasswordVersion }`.
- **Unchanged:** AK, AuthK, the key pairs, vault keys, items and other members' access. Only one row changes, so there is no partial state if the request is interrupted.
- **Silent upgrade:** after a normal unlock (not after the password-reuse path A6), the client calls `PUT /account/keys/kdf-upgrade` with the same body.
  - The client calls it when its defaults are at least as high as the stored values on both axes and higher on one.
  - Needs `X-Auth-Key`, no step-up. The server accepts only "stronger" parameters (the same rule), otherwise 400.
  - It also bumps `MasterPasswordVersion`.
  - A failure is retried at the next unlock.
- **When unlocking**, the client refuses stored parameters outside the allowed range (5.1).
- **Emails and audit:** `MasterPasswordChanged` (53) and an email. `KdfUpgraded` (54) with no email.
- **Limitation (7.10):** someone who already had the old MP **and** a copy of the `UserKeys` row already knows AK. Only a full rotation locks them out.

### Encryption keys and full account key rotation
*Screens: P7 · SECURITY-GUIDE.md: 7.12, 7.10 (limitation), 7.6*

#### How to use
1. Go to **Settings → Encryption keys** (`/settings/keys`). You see:
   - **Your fingerprint**, for others to compare with you;
   - **Key details**: account key version, master password protection (Argon2id, MiB, passes) and the date the keys were created;
   - **People you've pinned**, each marked **Verified**, **Not compared** or **Blocked**.
2. A **Key changed** chip appears next to a pinned person whose current keys differ from the pin. It links to the key-changed screen. **Account deleted** marks a person whose account is gone.
3. To remove a pin, click **Remove pin** and confirm. The next time, that person's keys are trusted on first use.
4. **Rotate all keys** is only for a suspected leak. Click **Rotate all keys…**. The dialog explains what will happen:
   - your account key, both key pairs and your master password are replaced;
   - the vaults you manage get a new key now, and the others are flagged for their managers;
   - your fingerprint changes;
   - every other device is signed out.
5. Enter your current master password, a new master password (same rules as P3) and confirm. Enter your login password in "Confirm it's you".
6. Keep the page open through "Reading your vaults…", "Creating new keys and re-encrypting…" and "Saving…".
7. The app locks. Unlock with the **new** master password. P7 then shows "All your keys were replaced."

#### How it works behind
- **Client (worker and key ring):**
  - Generates a new AK', new X25519 and Ed25519 key pairs, and a self-signature over `fam/v1/sig/keys/{userId}/{version+1}/…`.
  - Wraps AK' under MK' (new salt, built-in defaults) with AAD `…/{version+1}/mp`.
  - Derives AuthK' = `crypto_kdf_derive_from_key(32, 1, "fam_auth", AK')`.
  - Re-encrypts the pinned contacts and the recorded vaults under AK', with the new versions of the vaults it rotates.
  - Re-wraps the user's own copy of the VK of every vault they don't manage under AK'. This happens inside the key ring, so VKs never leave it.
  - Fully rotates every vault the user **manages** with the vault key rotation engine: new VK and new IKs, and the own roster entry gets the new fingerprint.
- **Client stops before sending (nothing sent)** if a vault key can't be opened on this device, if the server gives the user another access to a vault than its member list (`ownAccessDiffers`), if a member of a managed vault fails the 7.6 key checks, if anything in a managed vault doesn't open (the dialog lists what, as for a single vault), or if the contacts are missing, older than this device has seen or don't open.
- **API:** `POST /account/keys/rotate`.
  - Needs `[RequiresStepUp]`, the **current** AuthK in `X-Auth-Key`, and the new AuthK' in the body. Request limit 64 MiB, handled as a large request. A 429 is shown as “The server is busy right now”, and nothing was changed.
  - **Shape checks:** 32-byte keys, 73-byte wraps, KDF range.
  - The new self-signature is verified with the new signing key at `accountKeyVersion + 1`.
  - The re-encrypted contacts must be included.
- **Completeness:** the user's active, unexpired memberships must be split exactly as follows, or the answer is 409 and nothing is saved:
  - every managed vault appears in `vaultRotations`;
  - every other vault appears in both `ownVaultKeys` (at its current key version) and `rotationPendingVaultIds`.
- **Write:**
  - Each managed vault goes through the shared `VaultRotations.ApplyAsync` checks (members, items including trashed ones, revisions, folders, roster version +1). Grant signatures are checked against the **new** key.
  - Non-managed copies become `AccountKey` wraps with no grant, and those vaults get `RotationPending`.
  - In `UserKeys`: salt, parameters, wraps and public keys are replaced; `AccountKeyAuthHash = SHA-256(AuthK')`; `AccountKeyVersion++`; `MasterPasswordVersion++`; `AccountKeyCreatedAt = now`.
  - Every other session's refresh tokens are revoked.
  - All of this is one `SaveChanges`. A concurrency or foreign-key error returns 409 with nothing saved, and the client retries from a fresh read up to three times.
  - After the save, the server immediately forgets the ended sessions (`SessionValidator`).
- **After success:** the key ring locks at once. The old AuthK no longer matches the stored hash, so any further command sent with it would trigger the failed-auth-key email.
- **Emails and audit:** `AccountKeysRotated` (55) with counts only, plus `VaultKeyRotated` for each rotated vault. An email is sent.
- **Others:** members see the changed fingerprint (S7). In vaults this user doesn't manage, the managers must re-verify before their next rotation can include them.

### Export
*Screens: P8 · SECURITY-GUIDE.md: 8.2*

#### How to use
1. Go to **Settings → Export** (`/settings/export`). "Nothing is uploaded." The page asks you to make a new copy from time to time.
2. Under **Vaults**, tick the vaults to export. My vault is selected by default. Picking a shared or family vault shows a warning: "Your file is a copy the other members can't take back."
3. Under **Format**, choose one:
   - **Encrypted file (recommended):** enter a **File password**. It must reach at least Good strength. Confirm it.
   - **Plain JSON** or **Plain CSV:** tick **I understand this file is not encrypted**.
4. Enter your **Master password** to confirm it's you, then click **Export**.
5. The browser saves the file: `familypass-YYYY-MM-DD.json` or `.csv`, or `familypass-YYYY-MM-DD-encrypted.json` for the encrypted format. You see "Your file was saved. We sent you an email about the export." If some items couldn't be decrypted, the page tells you how many were skipped.

#### How it works behind
- **Everything happens in the browser** (`features/Export`). There is no data endpoint. Items come from the already-decrypted view models.
- **Re-prompt:** right before the file is built, the master password is checked on the device by decrypting `EncryptedAccountKey` (`opensAccount`). No network call carries it.
- **Encrypted file:**
  - Key = Argon2id(file password, NFKC-normalized; new 16-byte salt; built-in defaults 128 MiB, 4 passes; 32 bytes). Computed in the worker.
  - Ciphertext = XChaCha20-Poly1305 over the **padded** JSON document, in the 5.2 blob format, with AAD `0x01 ‖ "fam/v1/export/1"`.
  - The file header is self-describing: `format: "familypass-export-encrypted"`, `version: 1`, `kdf { algorithm, memoryKiB, iterations, salt }`, `cipher`, `data`.
  - `decryptExport` already reads the file. It refuses KDF parameters outside the 5.1 range before deriving.
  - The format is documented in `features/Export/FORMAT.md` for a future import.
  - The export AAD is a local constant of the file format. It is not one of the server contexts in 5.3.
- **Plain formats:**
  - JSON follows the documented schema.
  - CSV follows RFC 4180. A cell that starts with `=`, `+`, `-`, `@`, tab or CR is prefixed with `'` to stop spreadsheet formula injection.
- **Download:** the file is saved through a `Blob` object URL, which is revoked immediately.
- **Server:** after the download, the client calls `POST /account/activity { action: "export", format, count, vaultCount }`.
  - Needs the auth key.
  - `export` is on the allow-list. `format` must be `encryptedJson`, `json` or `csv`. Only the format and the counts are stored.
  - The server writes `ItemsExported` (56), shown as a warning in Security activity, and emails the user.
  - If this call fails, the file still exists, and the page says the export couldn't be recorded.
- **What the server sees:** that an export happened, its format and its counts. It never receives item data or the file password.

### Privacy policy and terms of use
*SECURITY-GUIDE.md: 1, 6.1, 8.1*

#### How to use
1. Open **Privacy policy** (`/privacy`) or **Terms of use** (`/terms`). The links are in the registration form, at the bottom of every signed-out page, and in **Settings → Privacy and terms**. You don't need to be signed in. They open in a new tab.
2. **Privacy policy:** what the server can't read, what it can read and why, who else gets some of it (other members, Brevo, Have I Been Pwned), how long everything is kept, the two cookies, your rights, and what encryption can't prevent.
3. **Terms of use:** how the app keeps data private, how to handle the two passwords, sharing, what isn't allowed, and the limits of what the operator is responsible for. They ask everyone to **export their data from time to time**, because nobody can restore it for them, and say which export files can be opened without the app.
4. Both pages name the person who runs the server and how to reach them. Without these two build settings, they show a warning instead.
5. The section "Where your data is stored" is still open: it names the hosting companies, countries and backup times once they are chosen, and until then asks people only to try the app out.
6. **Licenses** (`/licenses.html`), next to the other two links, credits the software, fonts and word lists by others that the app contains.

#### How it works behind
- **Texts:** `src/locales/en/privacy.json` and `terms.json`: the date of the last change, an introduction, and sections made of paragraphs, lists and tables. `features/LegalDocument` shows them. Change `lastChanged` together with a text.
- **Operator:** `VITE_OPERATOR_NAME` and `VITE_OPERATOR_CONTACT`, read when the web app is built. They aren't in the repository.
- **Kept true by a test:** `features/LegalDocument/__tests__/common.unit.test.ts` compares the times, cookie names and services in the texts with `appsettings.json` and the constants of the API. An environment that overrides one of these settings needs its own text.
- **New tab from Settings:** the auto-lock runs in the pages of the unlocked app, so the vault still locks on time while someone reads.
- **Licenses page:** a static page that every build of the web app creates from the packages it really contains, with their license texts and data notices. It also credits the EFF word list of the passphrase generator. The build fails if important credits are missing.
- **Not recorded:** the server doesn't store that somebody ticked the box. Nobody can register in the app without it.

### Delete account
*Screens: P9 · SECURITY-GUIDE.md: 7.13, 7.15, 8.1*

#### How to use
1. Go to **Settings → Delete account** (`/settings/delete-account`). A warning explains that your account, keys and My vault are deleted, and that you leave every vault and family.
2. Under **First, take care of your vaults**, work through the checklist. Each open step lists what is left:
   - **Hand over or delete the shared vaults you own:** **Hand over** opens the same dialog as leaving the vault. It is shown when other people are in the vault. **Delete vault** deletes it for everyone, after a confirmation.
   - **Leave the other vaults:** **Leave**, or **Decline** an invitation you haven't answered. Where you are the only manager of a family vault, **Review** takes you to the vault so you can make someone else a manager first.
   - **Hand over the families you own:** **Transfer** ownership, or **Delete family** when nobody else is in it. Both links lead to F8.
   - **Delete My vault:** done by the final button. A link offers an export first.
3. Under **Then confirm**, type your email and tick **I understand this can't be undone**. Click **Delete account**.
4. Enter your login password in "Confirm it's you". The app deletes My vault, then the account. You land on the sign-in page with "Your account was deleted."
5. If you've lost your master password, you can't unlock, so you can't use this page. Ask the person who runs the server: they can [delete the account](#administration).

#### How it works behind
- **API:** `GET /account/deletion-blockers` lists:
  - the personal vault;
  - owned shared vaults;
  - every other membership, with `lastManager` and `expired` flags;
  - owned families, with member and vault counts.
- **Final button (client), in this order:**
  1. Step-up.
  2. `DELETE /vaults/{personalVaultId}`, which needs the auth key. A 404 means an earlier attempt already deleted it.
  3. `DELETE /account`.

  My vault goes last on purpose: an account without it can't be unlocked any more. If `DELETE /account` fails and the app locks before a retry, the Unlock screen finds no personal vault and offers **Finish deleting my account** (step-up, then `DELETE /account`; still 409 while anything else is left). So no operator help is needed.
- **`DELETE /account`:**
  - Marked `[RequiresStepUp]` and `[AuthKeyExempt]`. Both allow-list tests pin this.
  - The exemption is safe because the server allows deletion only after every vault and membership is gone, and removing those needed the auth key.
  - Inside one database transaction it re-checks the blockers. Any vault (owned or personal), any `VaultMember` row (pending invitations included) or any owned family returns 409 with the list.
- **What is deleted (same transaction):**
  - family memberships, each audited as `FamilyLeft`;
  - family invitations addressed to the user (by email, or accepted by them). Pending invitations the user sent are revoked, and deleted by the next daily clean-up;
  - refresh tokens, favorites (`UserItemPreferences`), `UserPreferences` and `UserKeys`;
  - the Identity user, with its claims, logins, tokens and roles.

  If someone adds the user to a vault or family meanwhile, the foreign key fails, the transaction rolls back, and the answer is 409.
- **Audit anonymization:** for entries where the user is the actor or the target user, `IpAddress` and `UserAgent` are set to null, and the `deviceName` and `email` properties are removed from the details. The user ID stays as an opaque value. So do attribution IDs on other people's data, such as `CreatedByUserId` and `InvitedByUserId`. A new `AccountDeleted` (57) entry records counts only.
- **After commit:**
  - every session ID is forgotten by `SessionValidator`, so access tokens stop working at once;
  - the controller deletes the refresh cookie;
  - a confirmation email goes to the address the account had.
- **Re-registration:** the same email can register again afterwards.
- **Backups:** deleted data leaves backups within the 35-day retention. Restoring a backup brings deleted accounts back, so the operator must delete them again.
- **Edge case (inferred from the code, not tested):** if My vault was deleted but `DELETE /account` then fails and the app locks before a retry, the account can no longer be unlocked.

### Administration
*Screens: P10 · SECURITY-GUIDE.md: 7.13, 7.15, 8.1*

#### How to use
1. Only a **global administrator** sees **Settings → This server → Administration** (`/settings/administration`). The root README ("The administrator") says how to make an account one.
2. **Delete someone's account**, for a person who lost their master password:
   1. Confirm by phone or in person that the request really comes from them.
   2. Type their email and click **Look up**. The page lists what would be deleted and what they would leave.
   3. If other people still use a vault that would go with the account, the page names them and there is no delete button. Ask them to copy what they need to another vault and leave this one, then look up the account again.
   4. For each family they own that has other members, choose the new owner.
   5. Tick **I checked by phone or in person…**, click **Delete account** and confirm. Enter your login password in "Confirm it's you".
   6. They get an email and can register again with the same address.
3. **Settings of this server:** click **Check the settings** before you ask others to join, and after you change one. The page lists every setting that isn't safe, and the address the server sees you at. It should be your own public address.

#### How it works behind
- **API**, both for the role `GlobalAdministrator` only (401 signed out, 403 for everyone else):
  - `GET /users/deletion-preview?email=`: what `DELETE` would do. It has the rate limit of user lookups and is audited as `UserLookup`. 404 for an unknown email.
  - `DELETE /users/{userId} { newFamilyOwners: [{ familyId, newOwnerId }] }`: step-up and the auth key are required. 204, or 400 for the administrator's own account, 404 for an unknown one, 409 if something is in the way or changed since the preview.
- **The role** is in the access token, which the endpoint checks, and is read again from the database by the handler. So taking it away works at once.
- **What happens to the vaults and families** (`UserDeletionPlan`, used by both endpoints):

  | The person… | What happens |
  |---|---|
  | has a personal vault | Deleted |
  | owns a shared vault, or is the only permanent manager of a family vault | Deleted if nobody else has active, unexpired access; otherwise 409 |
  | is in any other vault | Leaves it like a removed member: `RotationPending`, favorites removed, its managers get an email |
  | has an unanswered vault invitation | It is cancelled, without a new key |
  | owns a family with other accepted members | The chosen member becomes the owner and gets an email |
  | owns a family without other accepted members | Deleted with its vaults and invitations |
  | is in any other family | Leaves it |

- **One transaction:** the plan is made inside it. A vault or membership that changes at the same moment makes a row version or a foreign key fail. Then everything is undone, the queued emails are discarded, and the answer is 409. The new owners must match the families that need one exactly, so a family that lost its last other member meanwhile isn't deleted unseen.
- **The account itself:** `AccountEraser` does the same clean-up as for [Delete account](#delete-account). The person gets the email `AccountDeletedByAdministrator`.
- **Audit:** every step names the administrator as the actor. `AccountDeletedByAdministrator` (60) keeps the administrator's IP address like their other entries, and is shown in their Security activity.

### End-to-end smoke tests
*Screens: all · SECURITY-GUIDE.md: 2, 7*

#### How to use
1. The **developer** opens `VanaCosmin.Family.E2E/` and runs `npm ci`, then `npm run e2e`. Use `npm run e2e:headed` to watch the browser. This needs Windows with a local SQL Server (or another one, set in `E2E_SQL_SERVER`), the .NET SDK and `dotnet-ef`.
2. Playwright then:
   - creates and migrates a fresh database `VanaCosmin.Family-E2E-<run id>`;
   - starts the API on https://localhost:7111 and the web app on port 5174;
   - runs the six scenarios;
   - drops the database at the end. Set `E2E_KEEP_DB` to keep it.
3. Results appear in the Playwright report. `npm run typecheck` and `npm run test:unit` check the helpers without a browser.

#### How it works behind
- **Scenarios:**
  1. Register, confirm, sign in, unlock, create, edit and search items, lock and unlock.
  2. Shared vault: invite, accept, auto-confirm, read, remove, rotation and the removal report.
  3. Family: invite an unregistered email, register, join, family vault, removal.
  4. Change the master password, then unlock in a second browser context.
  5. **No plaintext stored.**
  6. A mutation without `X-Auth-Key` is refused.
- **Test environment:**
  - emails go to a pickup directory, and the tests follow the links in them;
  - a random JWT secret;
  - the login-password hasher at the OWASP minimum, to save time;
  - no breached-password lookup and relaxed rate limits.

  The client still uses its built-in KDF defaults.
- **Scenario 5:** `support/database.ps1` searches every text, xml and binary column of every table for each recorded secret: passwords, titles, notes and master passwords. It looks for the text itself and for its UTF-8 and UTF-16 bytes. It also scans the API console log. The Serilog `Logs` table is covered by the database scan. It prints only table, column and needle index, never the value. Emails and family names are plaintext by design (6.1), so they aren't recorded as secrets.
- **Scenario 6:** signs in through `POST /auth/login`, checks that `GET /account` works, then checks that `PUT /account` without the header, or with a random one, returns 403 with the `AuthKey` error and changes nothing.
- **Status: not run yet.** Repository rules allow Playwright only when the user asks for it. Only the typecheck and the helper unit tests have passed. Selectors came from the code and `translation.json`, so the first run may need fixes. `verify.ps1` doesn't run the suite.

### Release hardening and run guide
*Screens: none · SECURITY-GUIDE.md: 2, 6.3, 8, 10*

#### How to use
1. The browser reaches the app and the API on one HTTPS origin, which serves the web app at `/` and forwards `/api/` to the API.
2. **SQL Server (Standard or Enterprise):**
   - create an app login (`db_datareader`, `db_datawriter`, `EXECUTE`) and a separate migrator login;
   - apply the migrations with the migrator login;
   - turn on TDE and back up its certificate off the server;
   - schedule daily encrypted backups, kept for 35 days.
3. Configure the API through environment variables (connection string, JWT secret, CORS origin, front-end URL, `AllowedHosts`, SMTP). The API refuses to start in Production with an unsafe setting and names each one.
4. Build the web app (`npm ci`, `npm run build`). Publish it with the security headers of `src/security/csp.ts`.
5. Point the host's health check at `GET /api/health`. It returns `Healthy` (200) or `Unhealthy` (503).
6. For a user who lost the master password: confirm their identity by phone or in person, then delete the account in **Settings → Administration** ([Administration](#administration)).
7. Before people join, check the settings in **Settings → Administration**. Every check must be safe.
8. Before real data, settle everything listed under "Open, blocking real data" below.

#### How it works behind
- **Startup checks (`ProductionSettings.cs`):** outside Development and Testing, startup fails if:
  - sensitive data logging is on;
  - CORS origins are missing or not https;
  - the front-end URL is not https;
  - `AllowedHosts` is missing or `*`;
  - the connection string uses `sa`, `TrustServerCertificate=True` or `Encrypt=False`.

  Swagger and EF sensitive data logging exist only in Development. HSTS is on outside Development.
- **Setting checks (`SettingChecks.cs`):** `GET /setting-checks` returns `{ safe, yourAddress, checks: [{ setting, safe, problems }] }`, for the role `GlobalAdministrator` only (401 signed out, 403 for everyone else).
  - It repeats the start-up checks and adds some that don't stop the API: the environment, `AutoConfirmEmail`, the breached-password check, emails saved to a folder, emails without encryption, and the visitor's address.
  - The address is checked with the request itself. It isn't safe if it is an internal address, or if `X-Forwarded-For` still holds an address the API didn't use.
- **Argon2id login hashing:** `PasswordHashingConfig.MaxConcurrentHashes` (default 4) caps parallel hashes. At startup the server checks that the peak memory (4 × 64 MiB) is at most half the memory available to the process.
- **Front end:**
  - the hosting's CSP must equal `csp.ts` and SECURITY-GUIDE.md 8.2, and `productionConfig.unit.test.ts` keeps those two equal;
  - `check-build.mjs` fails on any cross-origin script or stylesheet, inline scripts or `data:` assets;
  - `.npmrc` sets `min-release-age=6` and `save-exact`;
  - `npm audit`, build and test tools included, is checked for the front end and the E2E package, and `dotnet list package --vulnerable --include-transitive` for the back end.
- **Backups and purge:**
  - deleted data leaves backups within 35 days;
  - audit rows are kept 12 months, their IP address, user agent and device name 90 days, technical logs and trashed items 30 days;
  - restoring a backup brings deleted accounts back. The audit log of the database that was replaced names them (`AuditLogs.Action` 57 and 60), and the administrator deletes them again.
- **Open, blocking real data:**
  - independent cryptographic review;
  - full test run (browser and E2E);
  - fresh secrets per environment;
  - TDE and encrypted backups tried on a real edition (only LocalDB so far, which refuses them);
  - a restore test.

  Running the app in production mode with the least-privilege login was not exercised end to end.
- **Known limits:** a compromised front-end deployment, metadata visible to the server, a removed member's memory, lost master password = lost data, no MFA.

### Trash: empty trash and trash count
*Screens: V7 · SECURITY-GUIDE.md: 6.2 (DeletedAt), 7.16*

#### How to use
1. The menu shows how many items are in the trash: a number on the **Trash** entry on wide screens, or a badge on the Trash icon in the Items app bar on narrow ones. It is hidden at 0 and updates without a reload after you trash, restore or delete an item.
2. Open **Trash**. Items are deleted for good 30 days after they were trashed.
3. Click **Empty trash**: a red text button in the app bar, or in **More actions** on a phone. The dialog says "Delete the N items in the trash for good? This can't be undone." Confirm.
4. You see "Trash emptied". If one vault fails, the message names it ("Couldn't empty the trash of …"), and the other vaults are still emptied.
5. Only vaults where you have **Edit** or **Manage** are emptied. With **View** only, or nothing to empty, the button is hidden.

#### How it works behind
- **API:** `DELETE /vaults/{vaultId}/items?deleted=true`. The client calls it once per vault that has trashed items and where the member has Edit or Manage.
  - Without `deleted=true` the validator refuses the request (400), so this endpoint can never delete live items.
  - Authorization goes through `IVaultAccessService.RequireEditAsync`: a non-member gets 404, a View member 403.
  - Like every command, it needs `X-Auth-Key`.
- **Server action:**
  - loads only that vault's rows with `DeletedAt` set and removes them;
  - revisions and favorites go by cascade;
  - writes one `ItemPurged` audit entry per item (item ID, vault ID and revision only);
  - saves once, so a vault is emptied completely or not at all.
- **Related:** Empty trash reuses the purge rules of single-item **Delete now** (`DELETE /vaults/{vaultId}/items/{id}?permanent=true`). Separately, a daily job purges items trashed more than `ItemsConfig.TrashRetentionDays` (30) days ago, with no auth key: it carries out what a user started (7.16).
- **Count:** `useTrashCount` reads the same ciphertext list the Trash screen loads (`?deleted=true`, `Items` cache tags). Counting needs no decryption. The server learns nothing new: it already knows which items are trashed.
- **Tests:** back-end handler and endpoint tests. Front-end unit tests cover the plan and the failure list only. Per the repository rules, no browser test was written for the dialog or the badge.

### Trash: who deleted an item
*Screens: V7 · SECURITY-GUIDE.md: 6.2 (Items), 7.15*

#### How to use
1. Open **Trash**. Each row says who moved the item there:
   - "You deleted it {date}." if it was you;
   - "{name} deleted it {date}." for another current member of a shared or family vault;
   - "Deleted {date}." when the person is no longer a member, the member list can't be loaded, or the item was trashed before this feature.
2. Restore the item, or delete it for good, as before.

#### How it works behind
- **Stored:** a new column `Items.DeletedByUserId` (nullable GUID), added by migration `AddItemDeletedBy`. It is plaintext metadata, like `CreatedByUserId` and `UpdatedByUserId`.
  - It has no foreign key on purpose: the item outlives the member. After account deletion the column keeps an opaque ID that no longer names anybody.
- **Server:**
  - `TrashItemCommandHandler` sets `DeletedByUserId` together with `DeletedAt`, both on the server from the authenticated user. The client cannot choose them.
  - Trashing an item that is already in the trash is a no-op, so the first person and time are kept.
  - `RestoreItemCommandHandler` clears both fields.
  - `ItemDto.deletedByUserId` is returned only while `DeletedAt` is set.
  - Items trashed before the migration keep `null`.
- **Client:**
  - `deletedByWording` compares the ID with the signed-in user (case-insensitive).
  - For someone else in a shared vault, it looks the name up through `useVaultMemberNames(vaultId)` (`GET /vaults/{id}/members`). The result is kept in memory only and fetched once per vault.
  - Names are not encrypted. They are the member's display name or email, which the server already knows.
- **Security note:** this reveals nothing new to vault members, because the `ItemTrashed` audit entry already recorded the actor. The server could already see the actor in the audit log, and now also sees it on the item row.
- **Tests:** back-end trash and restore handler tests. Front-end unit tests cover the wording only, with no new browser tests.


## Findings for reviewers

Writing this guide meant re-reading the code. These points came up, and all six are now fixed.

| # | Where | Finding | Fix |
|---|---|---|---|
| 1 | Sign in, `UserLoginCommandHandler` | **Account enumeration by timing:** an unknown email was answered at once, while a known one first ran a 64 MiB Argon2id check | Unknown emails run a dummy Argon2id verification with the same cost |
| 2 | Sign in | **Account enumeration by lockout:** after 5 wrong passwords a real account answered "locked out", while an unknown email kept the generic error | A lockout, a wrong password and an unknown email get the same answer at the same cost |
| 3 | Forgot password, and every email | **Account enumeration by timing:** the reset email was sent over SMTP inside the request, so existing accounts answered more slowly | Emails go to a background outbox (`BackgroundEmailOutbox`) after the response; still only after the change is saved |
| 4 | Delete account | If `DELETE /account` failed after My vault was deleted and the app locked before a retry, the account couldn't be unlocked again and needed the operator procedure | Unlock reports a missing personal vault separately and offers **Finish deleting my account** (step-up only, no keys). Still refused as a possible attack if you weren't deleting |
| 5 | Transfer family ownership, text `familyTransferText` | The dialog said "master password", but the step-up asks for the **login** password | Wording fixed |
| 6 | Vault key rotation | No email was sent when a vault key rotated (SECURITY-GUIDE.md 8.1 lists "key rotation") | Every other active member is emailed after a complete rotation (`EmailTemplates.VaultKeyRotated`) |

Tests: `AccountDiscoveryTests`, `EmailServiceTests`, `EmailRegistrationTests`, `VaultRemovalAndRotationTests.A_rotation_emails_the_other_members_but_not_the_manager_or_the_removed_member`, `personalVault.unit.test.ts`.

## Glossary

| Term | Meaning |
|---|---|
| **AAD** | Associated data: a context string, e.g. `fam/v1/item/{itemId}/{revision}`. It is authenticated with each ciphertext but not encrypted, so a ciphertext only decrypts in its own place (SECURITY-GUIDE.md 5.3) |
| **AK – account key** | The user's random root key. Stored only wrapped under MK. Survives master password changes; replaced by an account key rotation |
| **Auth key (AuthK)** | Derived from AK. Sent as `X-Auth-Key` with every state-changing request. The server stores only its SHA-256 hash (7.16) |
| **Fingerprint** | A short, readable hash of a person's public keys. You compare it in person to make sure the server didn't swap keys (5.5, 7.6) |
| **Grant** | Ed25519 signature by a Manage member over "this vault key version goes to this person's public key" (7.6) |
| **IK – item key** | Random key per item; encrypts the item's content and revisions |
| **KDF** | Key derivation function. Here Argon2id: turns the master password into MK |
| **Lock / unlock** | Locked: keys are wiped from memory, the session stays signed in. Unlock: re-derive MK from the master password |
| **MK – master key** | Derived from the master password with Argon2id. Never stored or sent |
| **MP – master password** | The password that unlocks the vaults. Never leaves the device; can't be recovered |
| **Roster** | The vault's member list, encrypted under the vault key. Clients compare it with the server's list (7.6) |
| **Rotation** | Replacing a key with a new random one and re-encrypting what it protects. Vault keys rotate after someone loses access (7.7); the account key rotates on request (7.12) |
| **Sealed box** | X25519 public-key encryption. Used to hand a vault key to a person who isn't online |
| **Step-up** | Typing the login password again before a dangerous action. Valid for 5 minutes (8.1) |
| **TOFU** | Trust on first use: the first fingerprint seen for a contact is pinned, and any later change is a loud warning |
| **VK – vault key** | Random key per vault, versioned. Each member holds a copy wrapped for them |
| **Zero knowledge** | The server stores only what it can't read: it never has the keys that decrypt vault contents |
