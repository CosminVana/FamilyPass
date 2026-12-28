# Getting Started

Make sure you have [Node LTS](https://nodejs.org/en/download) installed (npm 11.10+ so `.npmrc`'s `min-release-age` supply-chain delay is applied).

Install packages using `npm ci`. Create an `.env` file and set up the variables accordingly (check `.env.example`).
Run in dev mode using `npm run dev`, other [scripts are available](#scripts).


# Conventions

### Component hierarchy

The file structure reflects the dependency hierarchy. There are three levels of UI building blocks, and imports must always flow **downward** — a module may only import from levels below it, never from siblings or levels above.

```
src/
├── components/   # Presentational, reusable UI primitives
├── features/     # Stateful, domain-aware building blocks
└── scenes/       # Routed pages that assemble features and components
```

#### Components

Dumb, presentational building blocks with no business knowledge. They receive data and callbacks via props and have no awareness of the application state.

- May import from: 3rd party libraries and shared infrastructure (excluding `store/`)
- May not import from: other components, features, or scenes

#### Features

Stateful, domain-aware building blocks. They encapsulate a self-contained piece of functionality and may interact with the application state.

- May import from: components, 3rd party libraries, and shared infrastructure (including `store/`)
- May not import from: other features or scenes

#### Scenes

Routed page-level components. Their sole responsibility is to assemble existing features and components into a page — business logic belongs mostly in features, less so in scenes.

- May import from: features, components, 3rd party libraries, and shared infrastructure
- May not import from: other scenes

### Nesting

Any level may contain nested sub-components that are specific to that part of the hierarchy. The same downward-only import rule applies: a parent may import its children, but a child may never import its parent or a sibling.

```
features/
└── AppSelect/
    ├── index.ts
    ├── AppSelect.tsx
    └── AppSelectOption/     # specific to AppSelect, not exported outside it
        └── AppSelectOption.tsx
```

### Shared logic

When logic needs to be shared within a subtree (e.g. between sub-components of a feature), extract it into a co-located `common.ts` file at the nearest common ancestor.

For logic reused across multiple features or scenes, place it in the `hooks/` directory at the `src/` root, which is part of shared infrastructure and may be imported at any level.

### Shared infrastructure

The following are special-cased as shared infrastructure and may be imported at any level, subject to the component restriction on `store/` noted above:

- `src/hooks/`
- `src/store/`
- `src/config.ts`
- `src/theme.ts`
- `src/localization.ts`

### Security rules (SECURITY-GUIDE.md 8.2)

- **CSP:** defined once in `src/security/csp.ts`. Production: `PRODUCTION_CSP` (sent by the hosting server and by `npm run preview`). Development (`npm run dev`): `developmentCsp()`, which only adds `'unsafe-inline'` scripts (React Refresh preamble) and the HMR websocket. Vitest's own pages get no CSP.
- **Trusted Types are enforced** (`require-trusted-types-for 'script'`): no `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`dangerouslySetInnerHTML`, `eval`/`new Function`, or string script URLs. React, MUI and Emotion work unchanged (tested in `src/security/__tests__/trustedTypes.test.tsx`). `new Worker(url)` and `navigator.serviceWorker.register(url)` are script-URL sinks: create the URL through a **named** Trusted Types policy that only allows same-origin URLs: `trustedWorkerUrl()` in `src/security/trustedTypes.ts` (policy `family-vault-worker-url`, same origin and scheme, so no `data:`/`blob:`/third-party scripts). Import the worker's URL with `?worker&url` (`import url from './x.worker.ts?worker&url'`) and start it with `new Worker(trustedWorkerUrl(url), { type: 'module' })`. Don't register a `default` policy unless a library truly needs it, and document why next to it.
- **zod** runs in `jitless` mode (`src/security/zodConfig.ts`, imported first in `main.tsx` and the test setup), so it never probes `new Function`.
- **No third-party origins:** fonts come from `@fontsource`, nothing from CDNs. `build.assetsInlineLimit = 0` keeps assets out of `data:` URIs, which the CSP doesn't allow. `src/security/__tests__/externalOrigins.unit.test.ts` checks `index.html` and sources.
- **Supply chain:** `.npmrc` sets `min-release-age=6` (npm only installs versions published at least 6 days ago); CI installs with `npm ci` from the lockfile.

### App structure

- **Start-up** (`main.tsx`): the app renders inside `features/StartupGate`, which shows a loading state until `initSodium()` (and the dev API mock) finished, and a blocking error page if libsodium can't load. Nothing renders without the crypto module.
- **Routes** (`AppRoutes.tsx`; `App.tsx` mounts it under a catch-all route of `createBrowserRouter`, a data router, because `useBlocker` needs one): one route per screen, behind three guards from `features/RouteGuards`:
  - `PublicRoute`: signed-out screens (sign in, registration, password reset). `allowSignedIn` for screens that also work signed in (email links, A8, family invitations).
  - `SignedInRoute`: signed in, locked allowed (`/unlock`, A6). On `/unlock`, an unlocked key ring continues to `returnTo`.
  - `UnlockedRoute`: signed in **and** unlocked. Locked users go to `/unlock?returnTo=…`, signed-out users to `/login?returnTo=…`.
  - The guards read the key ring through `hooks/useKeyRingUnlocked` (subscribed to `keyRing.onLocked`/`onUnlocked`), so any lock leaves the screen at once. Read `returnTo` only through `hooks/useReturnTo` (`safeReturnTo` refuses other origins: no open redirect).
  - Screens not built yet are `scenes/Placeholder` (inside the shell) or `scenes/PublicPlaceholder`: replace the placeholder element in the route table with the real scene.
  - Ending the session (sign out, expired session) also locks the key ring (`resetAuth` listener in `store/store.ts`).
- **Shell** (`features/AppShell`): `AppShell` is the layout route of every unlocked screen (80px rail on sm, 264px drawer with the lock section on md+, from `hooks/useNavLayout`). Each screen renders `AppPage` with its `title` (the page's h1), optional `backTo` (detail page: back arrow, no bottom navigation), `primaryAction` (FAB on xs, app-bar button on sm+) and `actions`. `AppPage` renders the xs bottom navigation and the **Lock now** button. **Auto-lock** (SECURITY-GUIDE.md 7.3): the shell runs `hooks/useIdleLock(autoLockMinutes)`, with the minutes from `hooks/usePreferences` (`GET /account/preferences`, the API's defaults until loaded). Activity is pointer, keyboard and touch input; the hook compares timestamps and locks at once when the tab regains focus after the limit passed. Locking zeroes every key buffer (`keyRing.lock()`), keeps the access token and sends the user to `/unlock?returnTo=…`. Redux never holds decrypted data (`store/__tests__/lockState.test.tsx` guards it), so there is nothing to clear there; **any later decrypted cache or view-model store must subscribe to `keyRing.onLocked` and drop its data**.
- **Theme** (`theme.ts`): `palette.hues` (vault, tile and avatar colours, `hueFor(text)`), `palette.tint`, `palette.textSafe` (AA text colours), `palette.secret` and the `secret` typography variant (Roboto Mono, **for secrets and fingerprints only**). Contained primary buttons and the FAB use `primary.dark` for WCAG AA contrast.
- **Shared components:** `SecretText`, `ItemTile`, `VaultLabel`, `PermissionChip`, `StrengthMeter`, `Fingerprint`, `EmptyState`, `SettingRow`, `StepList`, `PasswordField` (show/hide toggle, `mono` for master passwords), `BrandMark` (presentational; they receive decrypted view models, never keys).
- **Signed-out screens** use `features/AuthLayout` (brand panel with the screen's message on md+, brand in the top bar below md, optional step progress and back arrow).
- **Registration** (`features/Registration`, routes `/register` → A2 `scenes/Register`, `/register/master-password` → A3 `scenes/CreateMasterPassword`): `RegistrationFlow` is the layout route; step 1 values live in its React state (never Redux or storage) and disappear when the flow unmounts. `buildRegistration` generates every key and the personal vault with `src/crypto` (Argon2id in the worker, built-in defaults) and returns the request plus the secrets; `useCreateAccount` sends it, signs in with the same email and login password, and hands the keys to the key ring (or wipes them on any failure). `security/passwordStrength.ts` (shared with the item form) lazy-loads `zxcvbn-ts`. The master/login password reuse rule is `security/passwordReuse.ts` (also used by the unlock check).
- **Sign in** (`features/SignIn`, A1 `scenes/Login`): `useSignIn` calls `POST /auth/login` (the `login` mutation names this device with `describeDevice()`, e.g. "Firefox on Windows", for the session list and the new-device email), starts the in-memory session and keeps the **login password in memory** (`security/sessionSecrets.ts`, a module variable, never Redux or storage) until the first unlock. Failures are classified by the error keys of the command response (`LockedOut`, `EmailNotConfirmed`, general = wrong credentials) and 429.
- **Unlock** (`features/Unlock`, A5 `scenes/Unlock`): `useUnlock` fetches `GET /account/keys` and `GET /vaults` (ciphertext only, not cached, nothing derived from the master password is sent), then `prepareUnlock` derives MK in the worker, opens AK, both private keys and the user's own vault keys, and verifies them: KDF parameters outside the built-in range are refused before deriving, public keys and the self-signature must match the private keys, and the personal vault's metadata `type`/`owner` must match its columns. `prepareUnlock` does **not** touch the key ring: its result is `commit()`ted (loads the keys, which makes the `/unlock` guard continue to `returnTo`) or `discard()`ed. The reuse check runs before `commit()`: a master password equal to the login password is held back as a *pending unlock* (`sessionSecrets.ts`) and the user goes to A6; A6 finishes with `continueUnlock()` or `cancelUnlock()`. Signing out wipes the login password and any pending unlock. After five wrong passwords the screen adds an increasing delay (`useUnlockThrottle`, UX only). A8 (`scenes/ForgotMasterPassword`) is informational.
- **Login password change and reset** (`features/LoginPassword`, A6 `scenes/ChangeLoginPassword`, A7 `scenes/ForgotPassword` and `scenes/ResetPassword`): pure Identity, no vault crypto; none of these calls sends the auth key (the allow-list in `store/baseQuery.ts`). A6 (`/unlock/change-login-password`) is reached only with a pending unlock; `useChangeLoginPassword` compares the new password with the master password through the pending unlock (`pendingUnlockConflictsWith`, same rule as the unlock check), sends `PUT /account/password` with the login password kept in memory, then `continueUnlock()`s and goes to `returnTo`. Without a pending unlock (e.g. after a reload) A6 redirects to `/unlock`, and opening `/unlock` drops a stale pending unlock. A7 asks for an email (`POST /auth/forgot-password`, the same "check your inbox" for every address, 60 s before another request) and `/reset-password?userId=…&token=…` (`POST /auth/reset-password`, also reachable while signed in; success ends the local session and goes to A1 with a confirmation). A link without its values, or an expired or used one, offers a new link.
- **Items list, search and details** (`scenes/Items`, `features/ItemList`, `features/ItemDetails`): V1, V2 and V3 are one scene, mounted on `/items` with `:itemId` as a child route, so the search text and vault filter survive opening an item. `useAllDecryptedItems()` (`features/VaultData`) loads `GET /vaults` and then every active vault's items with the `allItems` query (one request per vault, a vault that fails is reported in `failedVaultIds` instead of hiding the others) and decrypts them into the `VaultDataStore`. `hooks/useVaultSummaries` decrypts each vault's name and colour (`VaultSummary`) for labels, the vault filter chip, the drawer list (md+) and `?vault=:id`. **Search** (`ItemList/search.ts`) is an in-memory index over title, username, websites and notes (case- and accent-insensitive, every word must match, never passwords or hidden fields); it is rebuilt from the decrypted items and never persisted. From lg the list and the open item are side by side (the item gets its own header there); below lg an item is a detail page with a back arrow that keeps `?vault=`. Features don't import each other, so `ItemList` and `ItemDetails` take structural view models (`ListedItem`, `DetailItem`) that the scene fills from `VaultData`. **Clipboard** (`hooks/useClipboard`): `useCopy()` copies a value and `copySecret` clears it after the user's `clipboardClearSeconds` only if the page has focus and `clipboard.readText()` still returns the copied value (best effort; if the browser refuses to read, nothing is overwritten); a newer copy restarts the timer and locking clears at once. Website entries only become links for http(s) (`safeWebAddress`) with `target="_blank" rel="noopener noreferrer"`. Revealed secrets are masked again when the window loses focus and when another item is opened.
- **Items API and vault data** (`store/api/items`, `features/VaultData`): `items`/`item` queries and `createItem`/`updateItem` mutations (RTK Query) carry **ciphertext only**; changes send the auth key like every other change. A 409 on an edit means someone else saved first: `itemConflict(error)` returns the item as the server has it now (its `rowVersion` and `revision`), for the reload-and-merge flow of V4. `VaultDataLayout` (the layout route of all unlocked screens) provides a `VaultDataStore`, a plain object outside Redux that holds decrypted items and is cleared on every lock. `useDecryptedItems(vaultId, { deleted })` loads the vault and its items and decrypts VK → IK → payload with the key ring (`decryptItems`, in chunks that yield to the browser; no worker, because a worker would need its own copies of the keys). Every payload is validated with `itemPayloadSchema` (zod, SECURITY-GUIDE.md 5.4); a damaged or malformed item comes back as `{ status: 'failed', reason: 'key' | 'decryption' | 'format' }` and never stops the list. `encryptNewItem(vault, payload)` (ID, IK, revision 1, IK wrapped under the current VK) and `encryptItemEdit(item.source, payload)` (same IK, revision + 1, the `rowVersion` it is based on) build the request bodies with the AADs from `src/crypto/aad.ts`; payloads above 64 KiB throw `ItemTooLargeError` before anything is sent.
- **Create and edit items** (`features/ItemForm`, `scenes/EditItem`): V4 is one scene on `/items/new` (+ `?vault=:id`, used only when the user may add items there, else My vault) and `/items/:itemId/edit`. `ItemForm` (react-hook-form + zod, `itemFormSchema`) never sees keys: the scene passes `onSave(values) → SaveResult` (`saved` + where to go, `conflict` + the server's version as form values, or `error`), built by `scenes/EditItem/useSaveItem` on top of `encryptNewItem`/`encryptItemEdit`. Types are login, note and card; a card is stored as custom fields (cardholder, number and security code hidden by default) because the payload schema (5.4) has no card fields, and `toPayload` empties the fields a type doesn't use and drops custom fields without a value. The vault picker lists only vaults with Edit or Manage; an existing item's vault is fixed (moving is Share). The authenticator key isn't editable here but is carried through every edit. A create refused for a stale vault key version (`ItemKeyVaultKeyVersion`, i.e. a rotation) reloads `/vaults` and retries once. **Conflicts:** a 409 decrypts the server's version (`itemConflict`), remembers its `rowVersion` as the new base and opens `ConflictDialog` with the fields that differ (secrets masked until switched on); the user keeps theirs, takes the server's, or picks per field, and the merge is saved on top of the server's revision. Closing the dialog decides nothing: saving again reopens it. **Unsaved changes:** `useBlocker` (not while locked) asks before leaving and `beforeunload` warns on reload; a lock unmounts the form, so a draft never survives it (nothing is stored). `PasswordField`, `StrengthMeter` and `security/passwordStrength` (zxcvbn, lazy) provide reveal and strength; the "Generate" button opens the password generator.
- **Trash and purge** (`hooks/useItemTrash`, `features/TrashList`, `scenes/Trash`): Move to trash (V3 item menu, Edit or Manage only) asks first, calls `DELETE /vaults/{vaultId}/items/{id}` (a soft delete: only `deletedAt` is set, the item, its key and its history stay as they were), goes back to the list and offers **Undo** (`POST …/restore`) in a snackbar. V7 (`/items/trash`, the drawer's Trash entry on md+, an app-bar button below that) is `useAllDecryptedItems({ deleted: true })`: the trash of every vault the user can open, newest first, with the date it was deleted, the date it is gone (`purgeAt`, computed by the API from `ItemsConfig:TrashRetentionDays`) and the days left. **Restore** and **Delete now** (`DELETE …?permanent=true`, after a confirmation, only for an item that is already trashed) are hidden for `View` members; a damaged item is listed under a generic name and can still be deleted. All three actions go through `useItemTrash`, which sends the auth key like any change and reports `done`, `locked`, `forbidden` (403/404) or `failed`. The daily `TrashPurgeJob` (API, maintenance job) deletes items older than the retention period together with their history; trashed items stay part of the vault for key rotation.
- **Folders** (`store/api/folders`, `hooks/useFolders`, `features/FolderManager`): `allFolders` loads `GET /vaults/{id}/folders` per vault (a vault that fails shows its items without folders); `createFolder`/`updateFolder`/`deleteFolder` send ciphertext and the auth key like any change. `useFolders(vaultIds)` decrypts each name (padded JSON `{ name }` under VK, AAD `fam/v1/folder/{vaultId}/{folderId}/{keyVersion}`) in React memory only; a name that doesn't open leaves the folder unnamed. `buildFolderTree` sorts each level by name and puts orphans and (should the data have one) cycles at the top level, so every folder appears once; `folderSubtreeIds` and `folderPath` serve the filter and the dialogs. `useFolderActions` encrypts under the vault's current key (a refused key version reloads `/vaults` and retries once) and reports `done`, `locked`, `forbidden`, `conflict` (409), `invalid` (a refused parent) or `failed`. V1: `?folder=:id` filters the list to that folder and its sub-folders; the drawer (md+) shows the folder tree of the open vault (`?vault=`, or the only vault), below md the list has a folder menu. `FolderMenu` (Edit or Manage only) offers New folder, Rename or move (the parent select never offers the folder or its sub-folders) and Delete (its items and sub-folders move to its parent; the list then shows the parent). Shared and family vaults show the hint that everyone in the vault sees every folder. V4: the folder picker lists only the selected vault's folders, changing the vault clears it, and New item from a folder starts there (`/items/new?vault=&folder=`). Folders are tidiness only: they never change who can see an item.
- **Favorites** (`hooks/useItemFavorite`, `components/FavoriteToggle`): a favorite is the user's own (`PUT /vaults/{vaultId}/items/{id}/favorite { isFavorite }`, any member including `View`, auth key like any change); every item response carries `isFavorite` for the caller, so another member never sees it. `useItemFavorite().setFavorite(ref, isFavorite)` patches the cached `allItems`, `items` and `item` queries at once (optimistic) and undoes the patches when the API refuses, reporting `done`, `locked`, `forbidden` (403/404) or `failed`; it refetches nothing. `rebindEntry` (`features/VaultData/rebind.ts`) keeps the decrypted payloads when only metadata changed (same id, revision, key version and ciphertext), so a star, a folder move or a refetch never decrypts again or shows skeletons. V1: favorites come first under their own heading, then All items (they're listed in both); `?filter=favorites` lists only the favorites of every vault (drawer entry on md+, a Favorites chip on xs/sm); rows have a star on md+. V3: a star in the app bar or the item's header and an Add to / Remove from favorites menu entry. V4: an "Add to my favorites" switch, saved right after the item; if only the favorite fails, the item list says so.
- **Public keys, fingerprints and pinned contacts** (`hooks/useContacts`, `features/Contacts`, `components/ContactStatusChip`, scenes `VerifyKey` S6, `KeyChanged` S7, `EncryptionKeys` P7): the pins live in `UserKeys.EncryptedContacts` (padded JSON `{ contacts: { [userId]: { fingerprint, trust: 'tofu' | 'verified' | 'rejected', pinnedAt, verifiedAt?, email? } } }` under AK, AAD `fam/v1/contacts/{userId}/{accountKeyVersion}`), so they follow the user to every device and the server can't change them. `contactsStore` (module scope, never Redux) holds the decrypted pins and is reset on every lock and unlock. `loadContacts()` reads them once per session from `GET /account/keys` and **fails closed**: a blob that doesn't decrypt or parse (zod) throws instead of counting as "no pins", otherwise every known person would be trusted on first use again. The same document holds the **known vaults** (`vaults: { [vaultId]: { keyVersion, rosterVersion, keyHash, managers } }`); `updateContactsData(change)` edits both sections and every save writes both. `updateContacts(change)` saves one change at a time (`PUT /account/contacts` with the row version, auth key); on 409 it applies the change again on top of the other device's contacts. `lookupPerson({ email } | { userId })` fetches the keys (`GET /users/lookup?email=`, audited and rate-limited, or `GET /users/{id}/keys`), checks it is the person asked for, **verifies the self-signature** (`verifySelfSignature` in `src/crypto`), computes the fingerprint and compares it with the pin: `new`, `match`, `verifiedMatch`, `changed` (the pin is never replaced; only S6 does that) or `rejected`. Bad keys throw `PersonKeysError` and pin nothing. It only reads. `resolvePerson` does the same and pins a `new` person (TOFU): use it **only for people the user picked**, never for people the server names (members, granters), or the server could get a stranger pinned. `canShareWith(state)` is the gate for delivering vault keys. `usePersonResolver()` opens S7 the first time per session a person is `changed`; afterwards only the red chip shows it. S6 (`/people/:userId/verify?returnTo=`) shows the fingerprint as 8 groups of 5 digits: **Mark as verified** pins it as verified; **They don't match** stores it as `rejected` (blocked on every device) and reports `POST /account/activity { action: 'fingerprintMismatch', targetUserId }`. S7 (`/people/:userId/key-changed`) explains the change and leads to S6. P7 shows the user's own fingerprint; P1 links to it. S6 and S7 are pages in the shell (back to `returnTo`, else Vaults), not dialogs over a vault page.
- **Shared vaults** (`hooks/useVaultSummaries`, `hooks/useVaultActions`, `hooks/useVaultMemberNames`, `features/VaultForm`, `features/VaultIntegrity`, `features/VaultPeople`, `components/VaultTile`, scenes `Vaults` S1, `Vault` S2, `NewVault` S3): `useVaultSummaries()` runs **the checks of every vault open** (SECURITY-GUIDE.md 7.6) in `summarizeVault`: the key of the current version (the member's own AK copy is opened on demand, a sealed copy waits for its grant to be verified), the metadata (`fam/v1/meta/{vaultId}/{vkVersion}`; its `type`/`owner` must match the plaintext columns), the roster (`fam/v1/roster/{vaultId}/{vkVersion}/{rosterVersion}`, zod-checked) and **rollback** (the highest roster and key versions seen per vault, module scope in `integrity.ts`, cleared on lock and started again at each unlock from the known vaults in the encrypted contacts). A vault that fails gets a `problem` (`noKey`, `unreadable`, `mismatch`, `rollback`, or for a sealed key `checkingKey`, `keyCheckFailed`, `needsApproval`, `granterChanged`, `keyRefused`): it is returned in `blocked` (S1 lists it as "can't be opened", S2 shows `VaultProblemAlert` and what to do, `SealedKeyActions`) and never in `vaults`/`usable`, so its items, folders and filters aren't used anywhere. `rosterIssues(roster, members)` compares `GET /vaults/{id}/members` with the roster: S2 shows a red row for someone no manager added (`notInRoster`) or with another permission (`permissionDiffers`). S3 (`/vaults/new`, a page like S6) builds the vault on this device (`buildNewVault`: random ID, VK v1, metadata and roster with the creator as `manage` and their fingerprint, own copy under AK `fam/v1/vk/{vaultId}/1/{userId}`) and the key joins the key ring once the API accepted it. Rename (Manage) re-encrypts the metadata with the row version (409 → "someone else changed this vault"); delete asks for the vault's name to be typed. Item counts (S1, drawer) come from the ciphertext list the item list already loads (`useVaultItemCounts`), nothing is decrypted for them. `useVaultMemberNames(vaultId)` names the members in V3 ("Edited … by Ana") and V6; a former member stays "another member".
- **Vault members: invite, accept, confirm** (`hooks/useVaultMembers`, `features/VaultInvite`, `scenes/VaultInvite`, `features/VaultForm/PeoplePicker`): S5 (`/vaults/:vaultId/invite`, managers of shared vaults) looks the person up with `usePersonResolver` (TOFU pin, blocked on a changed or rejected fingerprint), then `buildInvite` adds `{userId, permission, fingerprint}` to the decrypted roster and uploads it as `rosterVersion + 1` with `POST /vaults/{id}/members` (a 409 means someone changed the roster: reload and retry). S3 invites the people picked one after the other, chaining roster versions. S1 lists invitations (Accept → `POST …/members/me/accept`, Decline → `DELETE …/members/me`). Key delivery is automatic: `useVaultKeyDelivery` (mounted in `AppShell`) runs after each vault list load and (a) for vaults the user manages, fetches `GET …/members?status=PendingKey` and confirms each person whose current fingerprint matches their roster entry and whose pin allows sharing (`confirmationDecision`): it seals the vault key to their X25519 key and signs the grant string (`buildGrant`, `PUT …/members/{userId}/key`); (b) for keys sealed to the user, runs `checkGrant` → `acceptGrant` → `openVerifiedGrant`, **the only way a sealed key enters the key ring** (`keyRing.acceptSealedVaultKey`; unlock opens own copies only): signature with the granter's looked-up keys, no rollback, the same key for a known version, metadata, and a roster that lists the user and the granter as a manager with the same fingerprint. A granter never pinned, or a new key for a known vault from someone who wasn't its manager, needs the user's yes (`approveGrant`). Then it re-wraps the key under AK (`PUT …/members/me/key`). Outcomes are in `grantOutcomes` (cleared on lock); a changed pin runs the check again; (c) records the vaults that passed their checks (`rememberKnownVaults`). Nothing is confirmed or accepted when a check fails; the vault stays closed.
- **Permissions, expiry, removal and key rotation** (`hooks/useVaultMembers/access.ts`, `features/VaultRotation`, `scenes/RemovalReport`): managers change permission and access end in S2 (`PUT …/members/{userId}` with the roster listing the new permission; the last manager without an end date can't step down, `accessChangeProblem`). Removing a member (`DELETE …/members/{userId}`) is followed at once by a rotation on this device (`rotateVault`): `GET /vaults/{id}/rotation` reads every item (trash included) with its revisions, folders, metadata, roster and members; `buildRotation` creates VK n+1 and a new IK per item, re-encrypts every blob, drops people the server no longer lists from the roster and gives the new key to every member holding it (own copy under AK, others sealed + signed grant), stopping if the server lists someone the roster lacks or a member's fingerprint doesn't match. `POST /vaults/{id}/rotate` takes it all at once; a 409 starts over (up to 3 times). Progress shows in a dialog that can't be closed; S8 lists the items the person could see, from an in-memory report (`features/VaultRotation/report.ts`, cleared on lock; titles never go to navigation state). Leaving, expiry, or a removal that didn't finish leaves the vault `RotationPending`: S2 shows a banner, managers get "Finish removing".
- **Share (move) and copy** (`hooks/useItemShare`, `scenes/ShareItem`, `encryptItemMove` in `features/VaultData/itemCrypto.ts`): S4 (`/items/:itemId/share`) lists the vaults where the user has Edit (`shareTargets`). A manager of the item's vault moves it (`POST /items/{id}/move`): always a new IK, the payload at revision 1, the IK wrapped under the target VK with the target's AAD; history stays behind. Anyone else (or `?copy=1`) copies it: a new item with a new ID and IK (`encryptNewItem`). "New shared vault" opens S3 with `returnTo`, which comes back with `?target=` preselected. V3's menu links Share/Move and Copy.
- **Families** (`hooks/useFamilies`, `scenes/Families`, `scenes/NewFamily`, `scenes/Family`, `store/api/families`): F2 posts `POST /families` (plaintext name, the user becomes Owner), then builds the default "Family" vault with `buildNewVault(details, familyId)` (metadata `type: 'family'`, `owner: familyId`; `POST /vaults` with `type: Family, familyId`). F1 cards and S1's per-family sections count vaults and items on this device from the vaults the user can open (`familyCards`, `groupFamilyVaults`); F3 lists the family's vaults the user is a member of (`vaultsOfFamily`) with tabs for the family screens. The integrity check rejects a family vault whose metadata doesn't name its family. A family has no key: being in one never opens a vault.
- **Family invitations** (`hooks/useFamilies/invitations.ts`, `usePlannedInvites`, `features/PlannedInvites`, `scenes/FamilyInvite`, `scenes/FamilyInvitation`): F5 posts an email, a role and the family vaults the inviter manages (`plannableVaults`) as `plannedVaults`. F9 (`/families/invitations/:token`, public route) previews the invitation with `GET /families/invitations/preview?token=` (the token stays out of API paths, which are logged) and answers it by ID once unlocked; `invitationProblem` explains a closed invitation, another address or an unconfirmed one. F1 lists invitations to the user's confirmed address. `usePlannedInvites` reads `GET /families/invitations/sent` and lists the planned vaults of that family whose roster doesn't list the new member yet (`pendingPlannedInvites`). The server names the person, vaults and permissions, so `PlannedInvites` (S1; `PlannedInvitesNotice` in `AppShell` links to it) **asks the user first**; only then does `sendPlannedInvites` pin the person and run the S5 invite flow.
- **Family members** (`hooks/useFamilies/members.ts`, `features/FamilyHeader`, `scenes/FamilyMembers`): F4 lists `GET /families/{id}/members` with each member's family vaults. Owners and Admins switch Admin/Member (`canChangeRole`) and remove people (`canRemoveMember`); a removal drops them from every family vault on the server, then this device rotates the keys of the vaults it manages (`vaultsToRotate`) and links each S8 report. "Add to vaults" runs the S5 invite flow for the family vaults the caller manages (`addableVaults`). Ownership transfer (`POST /families/{id}/transfer-ownership`, step-up) gets its UI in F8.
- **Family vaults** (`hooks/useFamilies/vaults.ts`): F3 links Owners and Admins to S3 with `?family=`, which creates a family vault and picks its people from the family (`familyCandidates`) instead of by email. On a family vault S2 (F6) names the family, lists "Add from …" (opening S5 with `?person=`; S5 also picks from the family and shows open family invitations as "can be added after joining"), nudges a lone manager with a one-tap "Make … a manager" (`secondManagerCandidate`), and blocks leaving or stepping down for the last manager (`isOnlyManager`, `accessChangeProblem(…, keepOneManager)`).
- **Family settings** (`hooks/useFamilies/settings.ts`, `scenes/FamilySettings`): F8 renames the family (`PUT /families/{id}` with its row version; the name is plaintext), transfers ownership after step-up (`useStepUp().requireStepUp()`), leaves (`DELETE /families/{id}/members/me`) and deletes it (`DELETE /families/{id}`, typed name). `familySettingsView` decides what each role sees; `settingsOutcome` reads a 409 that lists vaults (`result.vaultIds`: those the user is the only manager of, or those the family still has) and `blockingVaults` names the ones this device knows.
- **Activity** (`hooks/useActivity`, `features/ActivityTimeline`, `scenes/SecurityActivity`, `scenes/FamilyActivity`): P6 (`GET /account/activity`) and F7 (`GET /families/{id}/activity`) page with `?type=&before=` (`useActivityFeed`, "Load older"). `describeEntry` builds each sentence (`activity_<Action>`) from names this device decrypted (`useActivityContext`: vault summaries and items, trashed included); hidden entries (family vaults the user isn't in) only say "a family vault", and an item no longer on this device is "an item that was deleted". `nextStep` adds the "Wasn't you?" link (P5, login password, P3).
- **Settings and account** (`scenes/Settings`, `scenes/Account`, `features/AccountForms`, `hooks/useAccount`, `scenes/ConfirmEmailChange`): P1 groups the rows and changes lock and clipboard preferences in place (`PUT /account/preferences`, refetched at once). P2 edits the name (`PUT /account`), starts an email change after step-up (`POST /account/email-change`; a banner shows `pendingEmail`) and changes the login password (`useSettingsLoginPassword`: before sending, `reuseCandidates` spellings are tried as the master password with `opensAccount`). The emailed link opens `/settings/account/confirm-email?email=&token=`, which confirms with the auth key (`POST /account/email-change/confirm`).
- **Master password** (`scenes/ChangeMasterPassword`, `features/MasterPassword`, `features/Unlock/masterPasswordWrap.ts`, `useKdfUpgrade`): P3 checks the current master password on this device (`opensAccount`), asks for a step-up, and sends AK wrapped under a new master key (new salt, built-in `KDF_DEFAULTS`, `keyRing.wrapAccountKey`) to `PUT /account/keys/master-password`. After an unlock with parameters below the defaults (`needsKdfUpgrade`), `useUnlock` sends the same kind of wrap to `PUT /account/keys/kdf-upgrade` in the background.
- **Encryption keys and key rotation** (`scenes/EncryptionKeys`, `features/AccountRotation`): P7 shows the own fingerprint, key details (`useAccountKeysQuery`) and the pinned contacts (remove a pin with `updateContacts(removePin(id))`). "Rotate all keys" (`RotateKeysDialog`) checks the current master password, asks for a step-up and runs `rotateAccount`: `planAccountRotation` splits the vaults, `buildAccountRotation` makes new AK/key pairs/AuthK', re-wraps the other vaults' keys (`keyRing.rewrapVaultKey`) and rotates managed vaults with `buildRotation(..., identity)` (new keys, new fingerprint in the own roster entry). One `POST /account/keys/rotate`; on success the key ring locks and P7 shows a notice after the next unlock.
- **Export** (`scenes/Export`, `features/Export`): P8 re-checks the master password on the device, builds the file in the browser (`toExportEntries`, then `serializeJson`/`serializeCsv` or `encryptExport` with a file password; format in `features/Export/FORMAT.md`), downloads it via a revoked `Blob` URL and reports only the format and counts (`POST /account/activity`, action `export`).
- **Delete account** (`scenes/DeleteAccount`, `features/AccountDeletion`): P9 loads `GET /account/deletion-blockers` (refetched on every vault or family change) and shows them as a `StepList` (`deletionSteps`). The first open step offers its actions (delete a vault, leave or decline, or a link to the vault or to F8). The final button (`useDeleteAccount`) asks for a step-up, deletes My vault and then the account (`DELETE /account`, 409 with the blockers if anything is left), ends the session and opens A1 with a notice.
- **Empty trash and trash count** (`scenes/Trash`, `features/TrashList` `emptyTrashPlan`, `hooks/useVaultSummaries/useTrashCount.ts`): V7's "Empty trash" calls `DELETE /vaults/{id}/items?deleted=true` for each vault where the member may delete. The trash count (drawer, Items badge below md) comes from the cached ciphertext list and follows every trash change.
- **Who deleted it** (`features/TrashList` `deletedByWording`): V7 rows say "You deleted it", "{name} deleted it" (names from `useVaultMemberNames`, loaded only for shared vaults where someone else deleted the item) or the generic "Deleted" when the person is unknown or no longer a member.
- **Release hardening**: production hosting headers live in `deploy/nginx/family-vault-headers.conf`. `src/security/__tests__/hostingConfig.unit.test.ts` keeps them equal to `src/security/csp.ts` and SECURITY-GUIDE.md 8.2. `scripts/check-build.mjs` also refuses third-party loads in the built scripts and stylesheets.

### Forms

Forms use `react-hook-form` + `zod`. The app is compiled with the **React Compiler**, which memoizes on object identity, while react-hook-form mutates `formState` in place. Read field errors from the `Controller` render prop (`render={({ field, fieldState }) => … error={!!fieldState.error}}`) or from `useFormState`, not from a destructured `formState.errors`, or error messages won't update. Zod messages are translation keys (`z.string().min(12, 'loginPasswordTooShort')`) passed through `t()`.

---

### Scripts

| Script | Command | Description |
|---|---|---|
| Dev server | `npm run dev` | Starts the Vite development server |
| Build | `npm run build` | Type-checks with `tsc`, produces a production bundle, then runs `scripts/check-build.mjs` (KDF worker is a same-origin chunk, no inline scripts, no `data:` assets) |
| Verify CSP | `npm run verify:csp` | After a build: serves `dist/` with the production CSP in headless Chromium and checks that libsodium starts and the built KDF worker derives the expected key without CSP violations |
| Preview | `npm run preview` | Serves the production bundle locally for inspection |
| Lint | `npm run lint` | Runs ESLint across the project |
| Format | `npm run format` | Formats all `src/**/*.{ts,tsx,json}` files with Prettier |
| Test | `npm run test` | Runs the unit tests (plain Node) in watch mode |
| Test (CI) | `npm run test:run` | Runs the unit tests once |
| Browser tests | `npm run test:browser` | Runs the browser tests once (headless Chromium via Playwright). Only on request |
| All tests | `npm run test:all` | Runs both projects once |
| Coverage | `npm run test:coverage` | Runs both projects once with V8 coverage (text + `coverage/` HTML report) and enforces thresholds |

---

### Environment variables

Copy `.env.example` to `.env` and fill in the values before running the application.

| Variable | Description |
|---|---|
| `VITE_API_BASE_URL` | Base URL of the backend API. Use `/api/` in development: the dev server proxies it to the API, so the `SameSite=Strict` refresh cookie works (see the root `README.md`) |
| `VITE_API_PROXY_TARGET` | Where the dev server proxies `/api` (default `https://localhost:7011`) |
| `VITE_API_MOCK_ENABLE` | Set to `true` to replace the API layer with MSW mock handlers |

#### Session handling

The access token is kept **in memory only** (`src/store/auth/tokenStore.ts`), never in Redux or browser storage; Redux holds only `auth.status` (`unknown` → `signedIn` / `signedOut`). The refresh token is an HttpOnly cookie the app never sees. On page load `AppRoutes` calls `restoreSession()` (silent `POST /auth/refresh`). `baseQueryWithReauth` (`src/store/baseQuery.ts`) adds the bearer token, sends `/auth/*` calls with `credentials: 'include'` and `X-Requested-With`, and on a 401 refreshes once (single-flight across concurrent requests) and retries; if the refresh fails, the user is signed out. Use `startSession(token)` / `endSession()` instead of touching the token directly.

#### Auth key (SECURITY-GUIDE.md 7.16)

`baseQueryWithReauth` sends `X-Auth-Key` (`getAuthKeyHeader()` from `src/crypto`: AuthK, derived from AK at unlock, wiped on lock) with **every POST/PUT/PATCH/DELETE except the allow-list** in `store/baseQuery.ts` (`/auth/*`, `PUT /account/password`, `DELETE /account`; it mirrors the API's `[AuthKeyExempt]` commands, so a new endpoint sends the key by default). While the key ring is locked such a call is not sent (the error is `LOCKED_ERROR`; the route guards have already moved the user to `/unlock`). A 403 whose `errors` contain `AuthKey` locks the key ring and sets `auth.notice = 'authKeyRejected'`, which the unlock screen shows ("Your session couldn't prove your master password. Unlock again.") until the next unlock.

#### Running with mocked API (incomplete)

Setting `VITE_API_MOCK_ENABLE=true` starts the application with [MSW](https://mswjs.io/) intercepting all network requests. This is useful for local development without a running backend. The mock handlers live in `src/test/handlers/` (one file per API area) and are combined in `src/test/server.ts`, which is shared between the dev server and the test suite.

---

### Testing

Vitest runs two projects (`vite.config.ts`):

| Project | Files | Runs in | When |
|---|---|---|---|
| **`unit`** | `*.unit.test.ts` | plain Node (`src/test/unitSetup.ts`: no DOM, no MSW) | Always: `npm test`, `npm run test:run`, `scripts/verify.ps1`. About 15 s. |
| **`browser`** | every other `*.test.ts(x)` | headless Chromium through Playwright, MSW, Testing Library (`src/test/setup.ts`) | **Only on request**: `npm run test:browser`, `verify.ps1 -FeBrowser`. Several minutes, and timing-sensitive on a busy machine. |

**Write focused unit tests.** Every new piece of logic ships with `*.unit.test.ts` tests (Definition of Done in `.github/copilot-instructions.md`): crypto, documents and their AADs, integrity checks, zod schemas, reducers and helpers. Keep that logic in plain modules (`common.ts`, `integrity.ts`, …) next to the component or hook that uses it, so it can be tested without rendering. A unit test that needs a fake API, a DOM, `Worker` or `location` doesn't belong in `unit`.

**Browser tests are kept and maintained, but not run** unless the user asks. Don't write new ones unless asked. When a change alters behaviour that an existing browser test checks, update the test in the same change (`tsc` and ESLint still check every test file); run it only when asked.

Tests are co-located with the code they cover inside a `__tests__/` folder:

```
features/
└── VaultForm/
    ├── common.ts                 (schema, constants)
    ├── component.tsx
    └── __tests__/
        ├── common.unit.test.ts   (unit: always run)
        └── component.test.tsx    (browser: on request)
```

Styling assertions and snapshot tests are not required.

#### Test infrastructure (`src/test/`)

| File | Purpose |
|---|---|
| `setup.ts` | Global setup: i18n, MSW worker start/reset/stop, `~/config` mock (`API_PATH` = `MOCK_BASE_URL`). |
| `render.tsx` | `renderWithProviders(ui, options)` wraps the Redux store, in-memory data router (like the app's, so `useBlocker` works), theme, i18n and the MUI `LocalizationProvider`. Returns `{ store, user, ...testingLibrary }`. |
| `user.ts` | `setupUser()` / `userEvent` from `@testing-library/user-event`. Prefer `user.click` / `user.type` over `fireEvent`. |
| `handlers/` | MSW handlers, one file per API area (`auth.ts`, `account.ts`, `items.ts`, …), combined in `handlers/index.ts`. `account.ts` serves `GET /account/keys` and `GET /vaults` from an account set with `setMockServerAccount` (reset after every test). `items.ts` is an in-memory item API (create, edit with row-version conflicts, list, trash, favorite) seeded with `setMockItems` (reset after every test). `users.ts` serves `GET /users/lookup` and `GET /users/{id}/keys` from `setMockPeople` (reset after every test; `getMockLookups()`). `account.ts` also stores `PUT /account/contacts` (auth key, 409 on a stale row version; `setMockServerContacts` plays another device) and records `POST /account/activity` (`getMockActivity()`). `folders.ts` is an in-memory folder API (create, rename/move with row-version conflicts and cycle checks, delete that moves items and sub-folders up) seeded with `setMockFolders` (reset after every test). `vaults.ts` serves the vault endpoints over the mock account: `POST /vaults` (auth key, 409 on an existing ID; `getMockCreatedVaults()`), `PUT /vaults/{id}/metadata` (409 with the current vault on a stale row version, 403 without Manage), `DELETE /vaults/{id}` and `GET /vaults/{id}/members` (`setMockVaultMembers`; by default only the signed-in user). Reset after every test. |
| `items.ts` | `makeTestVault()` (a vault whose key is in the key ring and wrapped for the member, with real encrypted metadata and roster; options for `name`, `icon`, `colour`, `type`, `permission`, `keyVersion`, `rosterVersion`, `memberCount` and `roster`), `testVaultSummary(overrides)` (a checked `VaultSummary` for component tests that need no crypto) and `serverItem(request)` (the record the API would return), for item tests. Needs an unlocked key ring. |
| `folders.ts` | `serverFolder(vault, id, name, parentId?)`: a folder record with its name really encrypted under the vault key, for folder tests. Needs an unlocked key ring. |
| `people.ts` | `makeTestPerson({ label, userId, email, accountKeyVersion })`: another user's public keys with a real self-signature (another label = a changed fingerprint), `withBadSignature()`, `servePeople()`, and `serveKeyRingAccount(contacts?)` (makes `GET /account/keys` serve the unlocked test key ring's account so contacts load and save). |
| `account.ts` | `createServerAccount()` builds a complete account (keys response + vault list) with the real registration code, `serveAccount()` makes the mock server serve it. Needs libsodium and the low-cost KDF mock. |
| `server.ts` | The MSW worker built from all handlers (tests and dev mock). |
| `crypto.ts` | Crypto fixtures (deterministic keys, cheap KDF override for tests only). `unlockTestKeyRing()` unlocks the real key ring with a test account (lock it again in `afterEach`). |
| `cspHarness/` | `/__csp-harness.html` (test server only, see `vite.config.ts`): a page served with the production CSP that runs libsodium and the real KDF worker (`src/security/__tests__/productionCsp.test.ts`). |
| `storageGuard.ts` | Finds `localStorage` / `sessionStorage` / `indexedDB` usage in `src/` (SECURITY-GUIDE.md 8.2). |
| `workers/` | Test-only Web Workers (the worker smoke test). |
| `__mocks__/` | Mock data factories. |

`renderWithProviders` options:

| Option | Default | Use |
|---|---|---|
| `route` | `/` | Initial URL of the in-memory router. |
| `routes` | `[]` | Extra `{ path, element }` routes (e.g. stub pages to assert navigation). `ui` renders for every other path. |
| `preloadedState` | `{}` | Initial Redux state, e.g. `{ auth: { token: 'abc' } }`. |
| `store` | new store | Pass your own store to dispatch or inspect it. |
| `withRouter` | `true` | `false` when `ui` brings its own router (e.g. `App`). |

```tsx
const { user, store } = renderWithProviders(<Login />, {
  route: '/login',
  routes: [{ path: '/register', element: <h1>Register stub</h1> }],
});
await user.click(screen.getByRole('link', { name: 'Register here.' }));
```

#### Testing Library philosophy

Tests should resemble the way a user interacts with the component. Prefer queries that reflect what a user sees and recognizes (`getByRole`, `getByText`, `getByLabelText`). Avoid `getByTestId` — if a query requires a test ID, consider whether the component exposes enough semantic meaning.

#### API mocking

Use [MSW](https://mswjs.io/) for API mocking. Default handlers live in `src/test/handlers/<area>.ts` so that mocks are realistic and reusable across tests; a new API area gets a new handler file added to `handlers/index.ts`. Per-test overrides (`server.use(...)`) are acceptable for edge cases such as error states, but the default behaviour should always be covered by the global handlers.

#### Coverage

`npm run test:coverage` measures `src/**` (excluding `src/test/`, tests and `main.tsx`). Thresholds: **70% lines** for `src/crypto/**`, `src/features/**` and `src/hooks/**`. Raise them over time; never lower them to make a change pass.

#### Crypto and workers

- Crypto tests use the fixtures in `src/test/crypto.ts`. Lower the Argon2id cost only through a **test-only module mock**, never through production configuration (SECURITY-GUIDE.md 5.1):
  `vi.mock('~/crypto/kdf', async (importOriginal) => (await import('~/test/lowCostKdf')).mockKdfModule(await importOriginal()))`. The factory must import `~/test/lowCostKdf` (libsodium only), not `~/test/crypto`, which imports `~/crypto` and would wait for the module being mocked.
- In unit tests, `unlockTestKeyRing()`, `makeTestVault()` and the other crypto fixtures work as in the browser (libsodium runs in Node); `unitSetup.ts` locks the key ring after every test.
- `vi.mock` paths in browser mode: use the `~/…` alias, not a relative path (relative mocks don't apply to modules imported by other modules).
- Production workers load through the Trusted Types policy (see *Security rules*); `src/test/__tests__/worker.test.ts` proves module workers work in browser mode.

#### Breakpoints

Resize the test page with `await page.viewport(width, height)` from `vitest/browser` (default 414×896, i.e. xs) and reset it in `afterEach`; `src/features/AppShell/__tests__` shows the pattern.

#### Browser storage guard

Nothing may be persisted in browser storage (SECURITY-GUIDE.md 8.2). ESLint (`no-restricted-globals` / `no-restricted-properties`) and `src/test/__tests__/storageGuard.unit.test.ts` both fail if `localStorage`, `sessionStorage` or `indexedDB` appear in `src/` outside `src/test/`. Allow-list entries need a plan to remove them.

