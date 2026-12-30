# Security guide

How Family Vault protects data: what is encrypted, who holds which key, and what the server and the app must check. Update it in the same change as the code it describes. The app isn't ready for real family data: the work isn't finished and hasn't been independently reviewed (10).

Numbers like (7.6) refer to sections of this guide.

1. [What we promise](#1-what-we-promise)
2. [Threats](#2-threats)
3. [Users, families, vaults, folders, items](#3-conceptual-model)
4. [Keys](#4-key-hierarchy)
5. [Cryptography and ciphertext format](#5-cryptographic-choices)
6. [Storage in SQL Server](#6-storage-in-sql-server)
7. [Flows: registration, unlock, sharing, removal, password changes, lost passwords](#7-flows)
8. [Rules for the server and the app](#8-rules)
9. [Baseline settings](#9-baseline-settings)
10. [Decisions](#10-decisions)

---

## 1. What we promise

The goal, in plain words:

1. **Stolen database:** the attacker finds only encrypted vault data.
2. **The person who runs the server** can't read anyone's vault from the database, the logs or the server.
3. **Other people** see only the vaults they were given, and nothing new after they are removed.

What the goal doesn't cover:

- **The web app's code.** The browser loads it from the server on every visit, so whoever controls the site could ship altered code that records the master password. Encryption can't prevent this. Never claim that the operator "can't possibly" read a vault; say "can't read it without shipping altered code".
- **Weak master passwords, once the server key is known too.** A stolen database alone gives nothing to test guesses on (5.7). Someone who also has the server key, or a user's login password, can test guesses offline. Argon2id makes each guess expensive (5.1) and easily guessed passwords are refused (7.1), but the estimate isn't a guarantee.
- **Metadata.** The server sees emails, names, who shares with whom, counts, sizes and times (6.1).
- **What someone already saw.** Nobody can be made to forget a password. After removing a person, change those passwords on the websites.
- **An infected device.** It can read whatever its user reads.

---

## 2. Threats

| Attacker | Outcome |
|---|---|
| Reads the database or a backup | Sees ciphertext, wrapped keys, salts, public keys, a hash of each auth key and metadata (6.1). **Can't test master password guesses**: that needs the server key, which isn't in the database (5.7). Login password hashes are Argon2id too (7.11) |
| Changes database rows | Can't forge readable data: every ciphertext is authenticated and bound to its place (5.3). Can delete, withhold or roll back data. Clients remember the versions they have seen: an older vault is refused (7.6) and an older item is marked (7.4) |
| Reads the database **and** the server key, or controls the server | Can guess master passwords offline, one user at a time, at Argon2id cost (5.1) |
| Steals a **login** password (there is no MFA) | Can sign in, download that user's ciphertext and see their metadata, and guess that user's master password offline. **Can't decrypt** without the master password, and **can't change or delete** vaults, keys or families: every such request needs the auth key (7.16). Can change the login password; the user takes the account back with an email reset |
| Controls the user's **email** | Can reset the login password: same as above. Can't change the account email, which needs the auth key |
| Steals a **master** password only | Needs the login password too, to get the ciphertext |
| User **forgets** the master password | Their copies of all vault keys are lost. Nobody can recover them (7.13) |
| Removed member | Loses server access at once, and can't decrypt anything new after the key rotation (7.7) |
| Server swaps in its own vault key | Refused: a sealed key is used only after the signature, fingerprint and roster checks, and a granter the user never dealt with needs their yes (7.6) |
| Member who isn't a manager writes a member list | Refused: a roster counts only when a manager of the last accepted roster signed it (5.6, 7.6) |
| Server adds someone nobody invited | Managers' apps give vault keys only to people on the encrypted roster (7.6). Family invitations need the inviter's confirmation, a fingerprint comparison and a match with the inviter's own record of the invitation |
| Server sends weak key derivation settings | Ignored: the app has its own defaults and range (5.1) |
| Altered web app, XSS or a malicious package | **Not prevented by encryption** (1). Reduced by a strict CSP, few dependencies, the lockfile, `min-release-age` and no third-party scripts |
| Malware on the user's device | Out of scope |

---

## 3. Conceptual model

```mermaid
erDiagram
    USER ||--|| USER_KEYS : has
    USER ||--o{ FAMILY_MEMBER : "belongs to"
    FAMILY ||--o{ FAMILY_MEMBER : has
    FAMILY ||--o{ VAULT : owns
    USER ||--o{ VAULT : owns
    VAULT ||--o{ VAULT_MEMBER : "grants access"
    USER ||--o{ VAULT_MEMBER : "has access"
    VAULT ||--o{ FOLDER : contains
    VAULT ||--o{ ITEM : contains
    FOLDER ||--o{ ITEM : organizes
    ITEM ||--o{ ITEM_REVISION : history
```

### 3.1 The building blocks

| Concept | What it is | Security boundary? |
|---|---|---|
| **User** | ASP.NET Identity user + cryptographic keys | Yes: owns an account key and key pairs |
| **Family** | A group of users with administrative roles (household, close friends, a small team) | **No.** It is an administrative boundary: who may invite, who may create family vaults. It has **no key**. |
| **Vault** | A container of items with **its own key** and its own member list | **Yes, the only sharing boundary.** Access to a vault = having its key + a `VaultMember` row + an entry in its encrypted roster. |
| **Folder** | Optional tree inside a vault for organizing items (encrypted name) | No: purely organizational. |
| **Item** | One entry: login, secure note, card, identity, Wi-Fi, SSH key, etc. | Has its own item key (for history, moving and future attachments). |

### 3.2 Vault types

All types use exactly the same crypto and the same tables. Only the owner and the rules differ.

| Vault type | Owner | Members | Typical use |
|---|---|---|---|
| **Personal** | A user | Only that user, **cannot be shared** | Created at registration, at most one per user. Private things. Only its owner can delete it (needed before deleting the account, 7.15). |
| **Shared** | A user | The owner + users they invite (family membership not required) | "Shared with Ana", "Streaming accounts", sharing with a friend outside the family. |
| **Family** | A family | Family members the family admins add | "Family", "Kids", "Home & utilities", "Parents only". |

A personal vault cannot be shared, so the user never accidentally exposes it, and sharing is always an explicit "this vault is shared" decision.

### 3.3 What people want to do, and how

| Goal | How |
|---|---|
| "Organize entries into folders/groups" (personal) | **Folders** in the personal vault. |
| "Create a family" | Create a **Family**. The client also creates a default **Family vault** named "Family" and adds the creator as `Manage`. |
| "Shared family vault; organize shared entries into groups" | **Family vaults** (one per audience, e.g. "Kids", "Parents only") + **folders** inside them. |
| "Share groups with selected family members" | A **Family vault** whose members are those people. Different audiences = different vaults, **not** different folders (folders are not a security boundary). |
| "Share an entry with another user" | UI action "Share…" → pick an existing shared vault with that person or create one ("Shared with Ana") → the item is **moved** into it (needs `Manage` on the source vault, which every user has on their personal vault). No per-entry sharing tables. |
| "Stop sharing without deleting the original entry" | A `Manage` member moves the item back to a personal vault. It gets a fresh item key and is re-encrypted (see [7.9](#79-moving-and-copying-items)). Other members can only **copy** it. |
| "Read-only or edit permissions" | `VaultMember.Permission` = `View` / `Edit` / `Manage`. |
| "Optional expiration dates" | `VaultMember.ExpiresAt`. Expiry removes the membership server-side and marks the vault `RotationPending`. |
| "See who has access" | List of `VaultMember` rows for the vault, checked by the client against the vault's encrypted roster (7.6). |

**Rule of thumb:** if two sets of secrets have different audiences, they belong in different vaults. Folders are for tidiness only.

### 3.4 Roles and permissions

**Family roles** (administrative, on `FamilyMember`):

| Role | Can do |
|---|---|
| `Owner` (exactly one) | Everything an Admin can do, plus transfer ownership and delete the family **once it has no vaults left** (each vault is deleted by its own `Manage` members). |
| `Admin` | Invite/remove family members, create family vaults (becoming their first `Manage` member), change members' family roles (except Owner). |
| `Member` | See the family member list, leave the family. Can only see family vaults they are a member of. |

**Vault permissions** (on `VaultMember`):

| Permission | Can do |
|---|---|
| `View` | Decrypt and read items. |
| `Edit` | `View` + create/edit/delete items and folders. |
| `Manage` | `Edit` + add/remove members, change permissions, rename or delete the vault, move items out of it, **perform key rotation**. |

Important properties:

- A family Admin is **not** automatically able to read family vaults. They only get a vault's key if they are a member themselves. Cryptography enforces this, not just the API.
- **Vault membership is managed only by the vault's `Manage` members**, never by family role alone: adding someone means wrapping the vault key for them, and only members hold it. Admins see only the family vaults they belong to.
- Only family members can be members of a family vault (server-enforced). Removing someone from the family removes them from all its vaults (7.7).
- A family vault must always have at least one `Manage` member. The server refuses the last one leaving without handing over.
- **The owner of a shared vault always manages it.** Nobody can remove them, lower their permission or give their access an end date, not even other `Manage` members. An owner who leaves hands the vault over to another active `Manage` member without an end date, in the same request (7.7).
- **`View` vs `Edit` is enforced by the server, not by cryptography.** A `View` member holds the vault key and could technically encrypt new data, so the API must reject their writes. This is unavoidable with symmetric vault keys.

---

## 4. Key hierarchy

```mermaid
flowchart TD
    MP["Master password<br/>(only in the user's head)"] -->|Argon2id + salt| MK["Master Key (MK)<br/>never stored, never sent"]
    MK -->|wraps| AK["Account Key (AK)<br/>random 256-bit"]
    AK -->|wraps| ENC["X25519 private key<br/>(receiving keys)"]
    AK -->|wraps| SIG["Ed25519 private key seed<br/>(signing grants)"]
    AK -->|crypto_kdf| AUTH["Auth Key (AuthK)<br/>proves AK possession to the server"]
    AK -->|wraps own copy| VK["Vault Key (VK)<br/>random 256-bit, per vault, versioned"]
    ENC -. "unseals copies<br/>shared by others" .-> VK
    VK -->|wraps| IK["Item Key (IK)<br/>random 256-bit, per item"]
    VK -->|encrypts| FN["Folder names, vault metadata,<br/>vault roster"]
    IK -->|encrypts| P["Item payload + revisions<br/>(title, username, password, URL, notes, custom fields)"]
```

| Key | Generated | Stored server-side as | Purpose |
|---|---|---|---|
| **Master password (MP)** | By the user | Never | Unlock. |
| **Master Key (MK)** | `Argon2id(MP, salt, params)` on the client | Never | Wraps AK. Replaced on master password change. |
| **Account Key (AK)** | Random, once at registration | `EncryptedAccountKey` (under MK), **the only copy** | The user's root key. **Survives master password changes.** |
| **Auth Key (AuthK)** | Derived from AK with `crypto_kdf_derive_from_key` | `AccountKeyAuthHash` = SHA-256(AuthK) | Proves to the server that the caller knows the master password (7.16). |
| **Encryption key pair** | X25519, at registration | Public key in the clear; private key under AK | Receive vault keys from other users. |
| **Signing key pair** | Ed25519 from a random 32-byte seed, at registration | Public key in the clear; seed under AK | Sign key grants and the user's own public key. |
| **Vault Key (VK)** | Random, per vault, new version on every rotation | One `VaultMember.EncryptedVaultKey` per member | Encrypts item keys, folder names, vault metadata and the vault roster. |
| **Item Key (IK)** | Random, per item | `Item.EncryptedItemKey` (under VK) | Encrypts the item payload and its revisions (and future attachments). |

Why the extra layers:

- **MK → AK**: changing the master password = re-wrap one 32-byte key.
- **AK → VK per vault**: sharing a vault = giving someone one key, and the rest of your data stays out of reach.
- **VK → IK per item**: an item and its revisions can be re-keyed on their own (moving it, stop sharing) without touching the rest of the vault; enables per-item attachments later.
- **AK → AuthK**: the server can check that a request comes from someone holding AK without ever learning AK. There is no recovery key, so the only way to obtain AK is the master password, and AuthK therefore proves knowledge of the master password.

Each raw key is used in exactly one way: it encrypts, opens sealed boxes or signs. The AAD says what each ciphertext is for (5.3). When a key is needed for something else (like AuthK), derive a subkey with `crypto_kdf_derive_from_key` instead of using the key itself. Two encryption keys are therefore also an input to BLAKE2b: AK, from which AuthK is derived, and VK, whose hash the client remembers (5.5). That is safe with these algorithms: BLAKE2b reveals nothing about its input and shares nothing with XChaCha20-Poly1305.

The login password is **completely separate** and never touches this hierarchy (see [7.11](#711-changing-the-login-password-aspnet-identity)).

---

## 5. Cryptographic choices

Use **one audited library on the client: `libsodium-wrappers-sumo`** (it includes Argon2id, XChaCha20-Poly1305, X25519 sealed boxes and Ed25519). Do not mix in hand-written crypto. All crypto lives in **one front-end module** (e.g. `src/crypto/`), which nothing else re-implements.

| Purpose | Primitive | libsodium API |
|---|---|---|
| Password → MK | Argon2id, 32-byte output | `crypto_pwhash` (`ALG_ARGON2ID13`) |
| Symmetric encryption (all wraps and payloads) | XChaCha20-Poly1305 (192-bit random nonce, safe to generate randomly) | `crypto_aead_xchacha20poly1305_ietf_*` |
| Delivering a VK to another user | X25519 sealed box | `crypto_box_seal` / `crypto_box_seal_open` |
| Signing grants and own public key | Ed25519, key pair generated from a 32-byte seed | `crypto_sign_seed_keypair`, `crypto_sign_detached` / `crypto_sign_verify_detached` |
| Subkeys derived from a key (AuthK) | BLAKE2b-based KDF | `crypto_kdf_derive_from_key` |
| Fingerprints, hashes inside signed messages | BLAKE2b-256 over canonical strings (5.5) | `crypto_generichash` |
| Hiding plaintext length | Padding to 256-byte blocks | `sodium_pad` / `sodium_unpad` |
| Randomness | CSPRNG | `randombytes_buf` |

### 5.1 Argon2id parameters

- Default for new wraps: **memory 128 MiB, iterations 4** (about 0.4 s on a desktop; phones are slower, so tune on your slowest target device).
- Parallelism is always **1**: libsodium's `crypto_pwhash` does not let you set it. `KdfAlgorithm = 1` implies it, so it is not stored.
- Allowed range: memory **19 MiB – 512 MiB**, iterations **2 – 10**. The lower bound is the OWASP minimum.
- **Both sides enforce the range.** The API rejects registration, master password changes and upgrades outside it, so a buggy client can't silently weaken a user. The client has the defaults and the range **built into `src/crypto/`**:
  - When it **creates** a wrap (registration, master password change, upgrade), it uses its own defaults, **never parameters received from the server**. Otherwise a malicious server could hand it cheap parameters and get an easily cracked `EncryptedAccountKey`.
  - When it **unlocks**, it refuses parameters outside the range: too low means a downgrade attempt, too high an attempt to freeze the device.
- Parameters are stored per user, so they can be **raised later**: on the next master password change, or silently on unlock when the stored parameters are below the client's current defaults (re-derive with the same master password and new parameters, re-wrap AK, send it as in 7.10).
- Salt: 16 random bytes per user, **regenerated on every new wrap**.
- Run Argon2id in a **Web Worker** so the page stays responsive while it runs.

### 5.2 Ciphertext format

Every encrypted value is stored as **one self-describing `varbinary` blob**:

```
[1 byte format version = 0x01][24 bytes nonce][ciphertext || 16 bytes Poly1305 tag]
```

The AEAD's associated data is **the version byte followed by the context string** from 5.3. Changing the version byte therefore causes a decryption failure, so it can't be used to force an older format once a second version exists.

Wrapped keys are 1 + 24 + 32 + 16 = **73 bytes**, including the Ed25519 signing key (wrap its 32-byte seed, not the 64-byte secret key). Payloads are variable. The format version lets you switch algorithms later without a schema change.

### 5.3 Associated data (AAD), binding ciphertext to its place

Every AEAD operation authenticates a context string. A DBA who copies a ciphertext from one row to another (for example, putting a family item's encrypted key into a different vault) causes a **decryption failure**, not a silent mix-up.

| Encrypted value | AAD |
|---|---|
| AK under MK | `fam/v1/ak/{userId}/{accountKeyVersion}/mp` |
| X25519 private key / Ed25519 seed under AK | `fam/v1/sk/{userId}/{enc\|sig}/{accountKeyVersion}` |
| Pinned contacts under AK | `fam/v1/contacts/{userId}/{accountKeyVersion}` |
| VK under AK (own copy) | `fam/v1/vk/{vaultId}/{vaultKeyVersion}/{userId}` |
| VK sealed to another user | Sealed boxes have no AAD → the sealed plaintext is 52 bytes: `vaultId` (16 bytes, RFC 4122 byte order) ‖ `vaultKeyVersion` (4 bytes, big-endian) ‖ `VK` (32 bytes). The **grant signature** covers it (5.5, 7.6) |
| Vault metadata under VK | `fam/v1/meta/{vaultId}/{vaultKeyVersion}` |
| Vault roster under VK | `fam/v1/roster/{vaultId}/{vaultKeyVersion}/{rosterVersion}` |
| Folder name under VK | `fam/v1/folder/{vaultId}/{folderId}/{vaultKeyVersion}` |
| IK under VK | `fam/v1/ik/{vaultId}/{itemId}/{vaultKeyVersion}` |
| Item payload / revision under IK | `fam/v1/item/{itemId}/{revision}` |

Use lower-case GUID strings in the 36-character hyphenated form, decimal integers, UTF-8 encoded, exactly as written. Document the strings in code next to each call. Where a GUID appears as **bytes** (the sealed plaintext), use RFC 4122 big-endian order; .NET's `Guid.ToByteArray()` uses a different order and must not be used for it.

### 5.4 Item payload

The **whole** item is one encrypted JSON document, so the server learns nothing about titles, URLs or usernames:

```json
{
  "type": "login",
  "title": "Netflix",
  "username": "family@example.com",
  "password": "…",
  "urls": ["https://netflix.com"],
  "notes": "…",
  "customFields": [{ "name": "PIN", "value": "1234", "hidden": true }],
  "totpSecret": null
}
```

Search, sorting and filtering by title happen **in the browser** after decryption.

**Padding:** before encryption, every variable-length plaintext (item payloads, revisions, folder names, vault metadata, rosters, contacts) is padded with `sodium_pad` to a multiple of **256 bytes**. Otherwise the ciphertext length reveals, for example, how long a password or a note is.

### 5.5 Signed messages and fingerprints

Signed and hashed inputs are UTF-8 strings built with the same rules as the AAD strings (5.3). Binary values are written as lower-case hex.

| Purpose | Input |
|---|---|
| Public-key self-signature (Ed25519, by the user) | `fam/v1/sig/keys/{userId}/{accountKeyVersion}/{hex(encPub)}/{hex(sigPub)}` |
| Vault key grant (Ed25519, by the granting manager) | `fam/v1/sig/grant/{vaultId}/{vaultKeyVersion}/{recipientUserId}/{hex(recipientEncPub)}/{hex(BLAKE2b-256(sealed))}` |
| Fingerprint (BLAKE2b-256) | `fam/v1/fp/{userId}/{hex(encPub)}/{hex(sigPub)}` |
| Vault roster (Ed25519, by the manager who saved it) | `fam/v1/sig/roster/{vaultId}/{vaultKeyVersion}/{rosterVersion}/{signerUserId}/{managersHash}/{contentHash}/{previousHash or "none"}` |
| Roster hash (BLAKE2b-256, for the chain of 5.6 and the known vaults of 7.6) | The signed roster message above |
| Vault key hash (BLAKE2b-256, for the known vaults of 7.6) | `fam/v1/vkh/{vaultId}/{vaultKeyVersion}/` followed by the 32 raw bytes of VK (not hex) |

The prefix of each string (domain separation) guarantees that a signature made for one purpose is never valid for another. The server can verify the Ed25519 signatures too (it has the public keys) and does, as a sanity check against buggy clients (8.1). Clients never rely on that check.

`managersHash` and `contentHash` are BLAKE2b-256 hashes of JSON arrays: the managers with their fingerprints, sorted by user ID, and every member (user ID, permission, fingerprint, access end) followed by every removed person. `previousHash` is the hash of the roster that this one replaces.

The vault key hash is stored only inside the encrypted contacts and is never sent or logged on its own.

### 5.6 Vault metadata and roster

Both are JSON documents, padded and encrypted under the vault key:

```jsonc
// EncryptedMetadata
{ "name": "Parents only", "icon": "lock", "colour": "#3366cc", "type": "family", "owner": "<familyId or userId>" }

// EncryptedRoster
{
  "members": [ { "userId": "…", "permission": "manage", "fingerprint": "…", "expiresAt": "2027-01-01T00:00:00.000Z" } ],
  "removed": [ { "userId": "…", "keyVersion": 3 } ],
  "proof": { "by": "…", "encPublicKey": "…", "sigPublicKey": "…", "previous": "…", "signature": "…", "steps": [ … ] }
}
```

- `type` and `owner` repeat the plaintext columns of `Vaults`. The client checks that they match, so the server cannot present a shared vault as the user's personal one.
- The **roster** is the authoritative member list of the vault (7.6). The API lets only `Manage` members upload it, and the server cannot produce one because it has no vault key. `fingerprint` is the recipient's fingerprint as verified by the manager who invited them. `expiresAt` is the access end a manager set, and is left out when there is none.
- `removed` lists people a manager removed, with the vault's key version at that moment. They may hold that key, whatever status the server gave them. It is left out when empty and keeps the latest 200 people. Inviting someone again takes them off it.
- `proof` is the signature (5.5) of the manager who saved this roster. Everyone with the vault key can encrypt a roster, so the encryption alone doesn't show that a manager wrote it. The signature covers the vault, both versions, the whole content and the hash of the roster before it, so signed rosters form a chain.
- `steps` holds the last 20 signed rosters at which the managers changed, without their member lists. A device that was away can follow them from the roster it accepted last to the current one.

### 5.7 Server key

`EncryptedAccountKey` is the only stored value a master password guess can be tested against. Before the API stores it, `AccountKeyProtector` encrypts it once more with the **server key**, which is never in the database. A copied database or backup is therefore not enough to start guessing. Users notice nothing.

- **Cipher:** AES-256-GCM with a random 12-byte nonce. Format: `0x01` + nonce + 73-byte ciphertext + 16-byte tag (102 bytes). The associated data holds the purpose and the user ID, so a value can't be moved to another user.
- **Where it applies:** registration, master password change, KDF upgrade and account key rotation encrypt it. `GET /account/keys` decrypts it for its owner. The client's formats don't change.
- **Second use:** a key derived from the server key (HKDF-SHA256 with its own purpose) hashes the email of a reserved registration ID (6.2), so the table doesn't show who tried to register.
- **Where the key comes from** (`IServerKeyProvider`): if `ServerKeyConfig:KeyVaultUri` is set, always from Azure Key Vault, whatever else is configured. Otherwise from `ServerKeyConfig:Key`. If the vault can't be read, the API doesn't start; it never falls back to the other key.
- **Start-up check:** the API refuses to start without a key, or with a key that doesn't open the most recently stored account key. If the database can't be reached at that moment, it logs a warning and starts.
- **Losing the key locks everyone out for good.** Back it up apart from the database backups: together they undo the protection.
- **The key must not change** while there are accounts. Moving it to Key Vault means storing the same value there.
- **What it doesn't stop:** whoever controls the server has both parts, and someone with a user's login password gets that user's value without the outer layer. Against them, the master password's strength counts (5.1, 7.1).

---

## 6. Storage in SQL Server

### 6.1 What the server can and cannot see

| Plaintext (server can see) | Encrypted (server cannot see) |
|---|---|
| Email, Identity data, login password **hash** | Master password, MK, AK, private keys, vault keys, item keys |
| Family name, family members and roles | Vault names, folder names, vault rosters |
| Which users are members of which vault and with what permission | Everything inside an item (title, username, password, URL, notes, fields) |
| Number of items per vault, padded sizes, timestamps, who modified what | Item revision contents |
| Public keys, KDF salt and parameters, SHA-256 of each user's auth key | Pinned contacts, known vaults (7.6) and seen item versions (7.4) |

The privacy policy in the app (`src/locales/en/privacy.json`) tells users what is in the left column, who else gets it and how long it is kept. Whoever stores, sends or logs something new about a person, or keeps it longer, updates that text in the same change.

If the family name should be private too, encrypt it under the default family vault's key. It's left plaintext here because invitations need to show it.

### 6.2 Tables

Identity tables (`AspNetUsers`, etc.) stay as they are, except that login password hashes use **Argon2id** (7.11). **Do not add crypto columns to `ApplicationUser`.** Keep them in a separate 1:1 table so Identity operations (`UpdateAsync`, security stamp changes) can never overwrite key material by accident.

All IDs are `uniqueidentifier`. All crypto values are `varbinary` in the format from 5.2. Add a `rowversion` concurrency token to every table that clients update (`UserKeys`, `Vaults`, `VaultMembers`, `Items`, `Folders`).

**UserKeys** (PK = `UserId`, FK → `AspNetUsers`)

| Column | Type | Notes |
|---|---|---|
| UserId | uniqueidentifier | PK/FK |
| KdfAlgorithm | tinyint | `1 = Argon2id` (libsodium, parallelism 1) |
| KdfSalt | varbinary(16) | Regenerated on every new wrap |
| KdfMemoryKiB / KdfIterations | int / int | Range enforced by both server and client (5.1) |
| EncryptedAccountKey | varbinary(102) | AK under MK, encrypted once more with the server key (5.7). The only copy of AK (no recovery) |
| AccountKeyAuthHash | binary(32) | SHA-256 of AuthK (7.16) |
| AccountKeyVersion | int | Increments only on full account-key rotation |
| MasterPasswordVersion | int | Increments on every master password change (audit and concurrency) |
| PublicEncryptionKey | varbinary(32) | X25519 |
| PublicSigningKey | varbinary(32) | Ed25519 |
| PublicKeySignature | varbinary(64) | Ed25519 self-signature over the `keys` string (5.5) |
| EncryptedPrivateEncryptionKey | varbinary(73) | Under AK |
| EncryptedPrivateSigningKey | varbinary(73) | 32-byte Ed25519 seed under AK |
| EncryptedContacts | varbinary(max) null | User's pinned fingerprints of other users, the known vaults (7.6) and the seen item versions (7.4), under AK. Created at registration; clients refuse a missing one |
| UpdatedAt, RowVersion | | |

**Families**

| Column | Type | Notes |
|---|---|---|
| Id | uniqueidentifier | |
| Name | nvarchar(100) | Plaintext (see 6.1) |
| CreatedByUserId, CreatedAt | | |

**FamilyMembers** (PK = `FamilyId, UserId`)

| Column | Type | Notes |
|---|---|---|
| Role | tinyint | `Owner`, `Admin`, `Member` |
| Status | tinyint | `Invited`, `Accepted` |
| InvitedByUserId, InvitedAt, JoinedAt | | |

Filtered unique index: one `Owner` per family.

**FamilyInvitations** (for emails that do not have an account yet)

| Column | Type | Notes |
|---|---|---|
| Id, FamilyId, Email, Role | | |
| TokenHash | varbinary(32) | SHA-256 of a random token sent by email. **Never store the raw token.** |
| ExpiresAt, AcceptedAt, DeclinedAt, RevokedAt | | Deleted daily once it can't be accepted, or 30 days after it was accepted (8.1) |

**Vaults**

| Column | Type | Notes |
|---|---|---|
| Id | uniqueidentifier | |
| Type | tinyint | `Personal`, `Shared`, `Family` |
| OwnerUserId | uniqueidentifier null | Set for Personal/Shared |
| OwnerFamilyId | uniqueidentifier null | Set for Family |
| EncryptedMetadata | varbinary(max) | Name, icon, colour and a copy of type and owner, under VK (5.6) |
| EncryptedRoster | varbinary(max) | Authoritative member list under VK (5.6, 7.6). Written only by `Manage` members |
| RosterVersion | int | Increments by exactly 1 on every roster change; part of the roster's AAD |
| CurrentKeyVersion | int | |
| RotationPending | bit | Set by the server when a member leaves or is removed; cleared by a rotation |
| CreatedAt, RowVersion | | |

Check constraint: exactly one of `OwnerUserId` / `OwnerFamilyId`. Filtered unique index: one `Personal` vault per user.

**VaultMembers** (PK = `VaultId, UserId`; index on `UserId`)

| Column | Type | Notes |
|---|---|---|
| Permission | tinyint | `View`, `Edit`, `Manage` |
| Status | tinyint | `Invited` (waiting for the user to accept), `PendingKey` (accepted, waiting for a manager to wrap the key), `Active` |
| InvitedByUserId | uniqueidentifier | |
| KeyVersion | int | Must equal `Vaults.CurrentKeyVersion` for `Active` members |
| WrapType | tinyint | `AccountKey` (own copy, symmetric) or `SealedBox` (from another user) |
| EncryptedVaultKey | varbinary(100) null | 73 bytes for `AccountKey`, 100 for `SealedBox`. Null until `Active` |
| GrantedByUserId | uniqueidentifier null | Signer of a `SealedBox` grant |
| GrantSignature | varbinary(64) null | Ed25519 over the `grant` string (5.5) |
| ExpiresAt | datetime2 null | |
| CreatedAt | datetime2 | |

**Folders**

| Column | Type | Notes |
|---|---|---|
| Id, VaultId, ParentFolderId (null) | | |
| EncryptedName | varbinary(max) | Under VK |
| KeyVersion | int | VK version used |

`ParentFolderId` must be in the same vault, and the API rejects cycles.

**Items**

| Column | Type | Notes |
|---|---|---|
| Id, VaultId, FolderId (null) | | |
| EncryptedItemKey | varbinary(73) | IK under VK |
| ItemKeyVaultKeyVersion | int | VK version that wraps the IK |
| EncryptedPayload | varbinary(max) | Payload under IK |
| Revision | int | Increments on every edit and every move, part of the AAD |
| CreatedByUserId, UpdatedByUserId, CreatedAt, UpdatedAt | | |
| DeletedAt | datetime2 null | Trash. Purge after 30 days |
| RowVersion | rowversion | Optimistic concurrency between family members editing at once |

Item type is deliberately **inside** the payload. Add a plaintext column only if server-side filtering is really needed. `FolderId` must be in the same vault. `Id` is generated by the client (it is part of the AAD); an ID that already exists is rejected with 409.

**ItemRevisions**: `ItemId, Revision, EncryptedPayload, CreatedByUserId, CreatedAt`. Encrypted under the same IK. Keep the last N (e.g. 10) revisions. Delete them when the item gets a new IK.

**UserItemPreferences**: `UserId, ItemId, IsFavorite`. Favorites are per user, also in shared vaults. Low sensitivity, plaintext.

**AuditLogs**: `Id, ActorUserId, Action, TargetType, TargetId, VaultId, DestinationVaultId, Timestamp, IpAddress, UserAgent, Details (json)`. `VaultId` is the vault an entry is about, and `DestinationVaultId` the one a moved item went to. **Never** log request bodies of crypto endpoints, ciphertext, keys, auth keys, passwords or tokens. Entries are deleted after 12 months. IP address, user agent and device name are personal data and are removed after 90 days (8.1).

**RefreshTokens**: stores a **hash** of the token, the device name, `SessionStartedAt`, `CreatedAt`, `ExpiresAt`, `RevokedAt` and `ReplacedByTokenHash` (rotation and reuse detection), and `DeviceHash`, by which a browser is recognized at its next sign-in (8.1). This table backs the devices and sessions screen.

**EmailCounters**: `Name, UserId, EndsAt, Count`. How many emails a user's actions sent in the current hour, and how many the server sent today (8.1). Ended rows are deleted daily.

**ReservedRegistrationIds**: `Id, EmailHash, ExpiresAt`. The user ID and vault ID of each registration attempt, reserved for its email for 5 days (7.1). `EmailHash` is an HMAC-SHA256 over the ID and the email, with a key derived from the server key (5.7), so neither the email nor which IDs belong together can be read. Ended rows are deleted daily.

### 6.3 SQL Server hardening (defence in depth)

- The application connects with a **least-privilege SQL login** (`db_datareader` / `db_datawriter` + `EXECUTE`). Migrations run with a separate, privileged principal.
- Enable **TDE** and **encrypted backups**. They don't replace client-side encryption, but they protect metadata on stolen disks and backups.
- Always Encrypted / `EncryptByKey` are **not needed** for vault data. The data is already ciphertext before it reaches the server.
- `EnableSensitiveDataLogging` must stay **off** outside local development.

---

## 7. Flows

Conventions: "client" = React app, "API" = ASP.NET Core. Steps marked 🔒 happen only in the browser.

### 7.1 Registration

1. User enters email, **login password** and **master password** (+ confirmation of each).
2. 🔒 Client checks the master password's strength (at least 14 characters or 4 words, and an estimated 10^13 guesses or more by `zxcvbn-ts` with English and Romanian word lists; Romanian words count with or without diacritics). A refused password comes with the reasons, such as a name or a year. The client gives advice but never proposes a password. It also checks that **master password ≠ login password** (checked again at every unlock, 7.2).
3. Client states plainly that **a forgotten master password cannot be recovered by anyone, and the vaults are then lost**, and the user must explicitly acknowledge it (for example by ticking a box with that sentence).
4. 🔒 Client generates: salt, AK, X25519 key pair, Ed25519 seed + key pair, Personal vault ID + VK.
5. 🔒 Client derives MK = Argon2id(MP, salt) with its built-in defaults (5.1) and AuthK from AK (7.16), and builds `EncryptedAccountKey`, encrypted private keys, the public-key self-signature, its own `VaultMember` row for the personal vault (VK under AK) + encrypted vault metadata and roster (only the user, `Manage`), and an empty contacts document (7.6).
6. Client sends **one request**: `POST /auth/register` with email, login password, AuthK and the key bundle. The master password, MK and AK are never sent.
7. API creates the Identity user, `UserKeys` (storing SHA-256 of AuthK), the Personal vault and the `VaultMember` row in **one transaction**. It validates the KDF range, blob sizes and the self-signature. The account starts **unconfirmed** and a confirmation link is emailed (8.1).
   - **Confirming needs the mailbox and the login password:** the link alone confirms nothing. The page asks for the login password of that registration, so the owner of the mailbox can't activate an account somebody else created, and that person can't activate it without the mailbox. Wrong passwords count towards the lockout (8.1).
   - **Email with an unconfirmed registration:** the new registration replaces the old one, in the same transaction, and older links stop working. An account that is still unconfirmed after 3 days is deleted by a daily job. Nobody can reserve an address they don't own.
   - **Email that already has a confirmed account:** the API changes nothing, emails the owner "Someone tried to create an account with your email", and answers the same `200` after the same password checks and Argon2id work. The form doesn't reveal which emails have accounts. The user ID and vault ID of a registration are checked before the email and stay reserved for that email for 5 days (`RegistrationIdReservations`, table `ReservedRegistrationIds`), whether or not an account was created, so they can't be tried again to find out.
8. 🔒 Client wipes **every** generated secret (MP, MK, AK, private keys, VK) and shows "Check your inbox". It does **not** sign in: the email must be confirmed first, and an email that already had an account gets the same answer, so a sign-in attempt could only fail or mislead. The first login and unlock (7.2) derive the keys again from the master password.

### 7.2 Login and unlock (any device)

```mermaid
sequenceDiagram
    participant U as User
    participant C as Client (React)
    participant A as API
    U->>C: email + login password
    C->>A: POST /auth/login
    A-->>C: access token (+ refresh token)
    C->>A: GET /account/keys
    A-->>C: salt, KDF params, EncryptedAccountKey, encrypted private keys, public keys
    U->>C: master password
    Note over C: MK = Argon2id(MP, salt)<br/>AK = decrypt(EncryptedAccountKey)<br/>private keys = decrypt(...)
    C->>A: GET /vaults (memberships + EncryptedVaultKey)
    C->>A: GET /vaults/{id}/items (ciphertext)
    Note over C: decrypt own copies of VKs → IKs → payloads in memory<br/>(sealed copies are checked after the unlock, 7.6)
```

- Logging in (authentication) and unlocking (decryption) are two separate steps. A user can be logged in but locked, for example after an idle auto-lock.
- `GET /account/keys` requires authentication. This keeps salts and wrapped keys away from unauthenticated users.
- Before deriving, the client checks the KDF parameters against its built-in range (5.1).
- A wrong master password = AEAD failure on `EncryptedAccountKey`. The server never learns whether the unlock succeeded. Limit unlock attempts **client-side** as UX only. Offline guessing needs the value this endpoint returns, and is then bounded by Argon2id, not by the server.
- **Login doesn't reveal accounts:** an unknown email, a wrong password, a locked account and an unconfirmed email all get the same answer, "Wrong email or password, or too many attempts". Unknown and locked accounts run a dummy Argon2id verification at the same cost. An unconfirmed email is not named even after the correct password: otherwise registering somebody's address and signing in with that password would show whether it was free. The sign-in page always reminds new users to confirm their email and offers to resend the link.
- **Unlock opens own copies only** (`WrapType = AccountKey`). Only someone holding AK can make such a copy, while anyone who knows the user's public key, the server included, can make a sealed one. A `SealedBox` copy is skipped at unlock and goes through the checks of 7.6 afterwards; until then the vault stays closed. A **personal** vault never has a sealed copy: one that does stops the unlock as an integrity failure.
- **Known vaults:** the versions recorded in the encrypted contacts (7.6) are loaded at unlock, so a rolled-back vault, or one with another key for a known version, is refused from the start.
- **Personal vault checks at unlock:** every vault's metadata `type` and `owner` must match the server's columns (5.6). A personal vault that is listed but doesn't open, or doesn't match, stops the unlock as an **integrity failure**. A personal vault that is **not listed at all** also stops it, with its own message: the server may be withholding it, or the user's own account deletion stopped after deleting it (7.15). Only in that case the screen offers **Finish deleting my account**, which needs only step-up (`DELETE /account` is auth-key exempt, 7.16, and still refused while any vault or membership is left). A user who wasn't deleting their account is told not to continue.
- **Reuse check:** the client keeps the login password in memory from login until the first unlock, then compares it with the master password. If they are equal, or equal ignoring case and trailing digits/symbols, it asks the user to change the login password before continuing. Then it wipes the login password. This also catches a login password set through the email reset flow (7.11).

### 7.3 Lock

Auto-lock after **15 minutes** idle (configurable, 1 to 240), on explicit lock, and on logout. 🔒 Wipe AK, private keys, all VKs, IKs and decrypted items (`sodium.memzero` on key buffers, drop object references). The access token may stay. Unlocking again needs only the master password.

- **Other tabs:** an explicit lock and a sign-out reach every open tab of the app in the same browser (`BroadcastChannel`; the messages carry no data). The idle auto-lock closes only the idle tab, so it doesn't interrupt the one in use. An unlock that was still running when the session ended is thrown away.
- **Logout:** lock and forget the access token first, then call the server. If the server doesn't confirm, tell the user and offer to try again: until then the refresh cookie still works in this browser. A new login waits for a running sign-out, so that can't remove the new cookie.

Wiping is **best effort** in a browser: key buffers (`Uint8Array`) can be zeroed, but strings (the typed master password, decrypted JSON, React state) are immutable and stay in memory until garbage collection. Keep keys in `Uint8Array`s only, and keep plaintext out of long-lived objects.

### 7.4 Creating and editing an item

1. 🔒 Generate a random IK, pad the payload (5.4), encrypt it with AAD `fam/v1/item/{itemId}/1`, wrap IK under the vault's current VK.
2. `POST /vaults/{vaultId}/items` with `{ id, folderId, encryptedItemKey, itemKeyVaultKeyVersion, encryptedPayload }`. The client generates the item ID because it is part of the AAD.
3. API checks: caller has `Edit` or `Manage` on the vault, `itemKeyVaultKeyVersion == CurrentKeyVersion`, blob sizes within limits, the folder is in the same vault, the ID is new.
4. Edit: 🔒 re-encrypt the payload with the **same IK** and `revision + 1`. `PUT` with `RowVersion`, and the API copies the old payload into `ItemRevisions`. On a concurrency conflict, the client reloads, shows the conflict and merges.
5. **Only the vault's current key version counts.** A rotation replaces every item and folder in one transaction, so 🔒 the client opens, edits and re-encrypts only those at `CurrentKeyVersion`. Any other item is shown as damaged, with its history, and any other folder has no name. The API refuses to edit an item whose `ItemKeyVaultKeyVersion` isn't the current one. When the key changes while an item is being edited, the client fetches the item again before saving.
6. 🔒 **Older versions are marked.** The revision is part of the AAD, so the server can't show old content under a new number. For each item that opens in the list, the client records the highest revision in the `EncryptedContacts` blob (7.6), so the record follows the user across devices. An item with a lower revision gets a red mark in the list and a warning above its content. It stays readable, because a restored backup looks the same. **Use this version** records the lower revision with a count of such decisions. When two devices' records are merged, the higher count wins, then the higher revision. An item at revision 1 needs no record. At 1,000 records, new ones replace those of items that are no longer listed.

Changing a shared password (for example, the Wi-Fi password) is just an item edit. History lets family members see the previous value.

### 7.5 Creating a shared or family vault

1. 🔒 Generate a vault ID + VK (version 1), encrypt the metadata (with type and owner, 5.6) and a roster containing only the creator as `Manage`, signed by the creator (5.6), wrap VK under the creator's AK.
2. `POST /vaults` (type `Shared`, or `Family` with `familyId`). For `Family`, the API requires the caller to be a family Owner/Admin. The creator becomes `Manage`, `Active`.
3. Add members as in 7.6. Members of a family vault must be members of that family.

### 7.6 Inviting and confirming (key substitution defence)

The server cannot wrap keys, so adding someone to a vault always ends with a **manager's client** wrapping the VK for them. This is the classic *invite → accept → confirm* flow:

```mermaid
sequenceDiagram
    participant M as Manager (client)
    participant A as API
    participant R as Recipient (client)
    M->>A: GET X's public keys + self-signature
    Note over M: verify self-signature<br/>compare fingerprint with pinned contact,<br/>not compared yet: compare it with X now
    Note over M: add {X, permission, fingerprint} to the roster<br/>sign it, re-encrypt it under VK, rosterVersion + 1
    M->>A: POST invite X to vault V {permission, encryptedRoster, rosterVersion}
    Note over A: VaultMember(X) = Invited
    A-->>R: notification / pending invitation
    R->>A: accept
    Note over A: VaultMember(X) = PendingKey
    M->>A: GET pending members + their public keys
    Note over M: roster signed by a known manager<br/>X is in the roster and X's recomputed<br/>fingerprint matches the roster entry
    Note over M: sealed = crypto_box_seal(vaultId‖version‖VK, X.encPub)<br/>sig = Ed25519(M.sigKey, grant string, 5.5)
    M->>A: PUT member X {sealed, sig, keyVersion}
    Note over A: VaultMember(X) = Active
    R->>A: GET vaults
    Note over R: verify sig with M's signing key, compare M with the pin<br/>open sealed box, check vaultId & version<br/>check metadata, known vault and roster:<br/>signed by a manager, X listed, M listed as Manage<br/>ask the user if M is new<br/>re-wrap VK under own AK (WrapType = AccountKey)
```

Two separate things are checked: that the public keys really belong to that person (**fingerprints**), and that a manager really added that person (the **roster**).

- **Fingerprints:** computed as in 5.5, shown as 8 groups of 5 digits or a short word list. Family members compare them in person or on a call, once. After that, the client **pins** them in the user's `EncryptedContacts` blob, so pins follow the user across devices. The server cannot read or edit them.
- **Comparison before adding:** nobody is added to a vault before the user compared fingerprints with them, whatever the permission. This holds for an invitation to a vault, the people picked for a new vault, adding a family member to vaults, and vaults planned in a family invitation. The app shows the fingerprint where the person is picked, and checks the pin again right before it builds the invitation. Adding someone doesn't need a comparison with the other members. Any manager's client can then deliver the key, because the roster records the compared fingerprint.
- **Known email, other account:** pins are stored by user ID, but the client also compares the email. If a known email leads to another user ID, or to another person the user already knows, the person counts as **changed**: sharing is blocked, the old pin stays, and the user must compare. This also covers an account that was deleted and registered again, and a contact who changed their email. After a comparison the email belongs to the compared account.
- **Contacts can't be taken away silently:** the contacts document contains a version that rises with every save. It is authenticated with the rest of the document, so the server can't change it. Each device remembers the highest version it has seen and refuses an older document. It also refuses a missing document (registration creates the first one) and one that doesn't open. While the document is refused, nobody is trusted and nothing is shared. The app says so after unlock, and only the user can start a new list or accept the older one. When a save conflicts with another device, both lists are **merged**: a pin, rejection, vault record or item record in memory is never dropped because the other list lacks it, and a decision always wins over trust on first use. A removed pin is recorded as removed, so a merge doesn't bring it back. **A new device, or one whose browser data was cleared, has no remembered version, so it can't tell that a document is old.** It still refuses a missing one.
- **Trust on first use:** a person whose fingerprint wasn't compared can be pinned, but **only if the user chose them**: someone they look up or pick to share with, whose vault key they accept, or whom they keep in a vault when its key changes (7.7). Such a pin isn't enough to add them to a vault. People the **server** names (vault members, granters, accepted family invitations) are looked up and compared, never pinned by that. Otherwise the server could get a stranger pinned and skip the approval below. A **changed** fingerprint for a known contact must show a prominent warning and block automatic confirmation.
- **Roster:** the vault's encrypted member list (5.6) is the authority on who should hold the key.
  - It counts only with a valid signature (5.6). The client accepts a roster signed by someone who was a manager in the last roster it accepted, either directly or by following `steps`, each signed by a manager of the one before. It refuses a missing or bad signature, a signer who wasn't a manager, and another roster for a version already accepted. The vault then stays closed with its own message, and gets no invitations, keys or rotation from this client.
  - A manager's client wraps the VK **only** for users in the roster whose current fingerprint matches their roster entry. A user the server lists but the roster doesn't is never confirmed, and the client shows a warning. Without this, a malicious server could create a pending membership for a real, pinned user nobody invited (for example a child in "Parents only") and have it confirmed automatically.
  - Every member's client compares the server's `VaultMember` rows (users and permissions) with the roster when it opens the vault, and warns about any user or permission the roster doesn't have. A user on the `removed` list whom the server lists again is flagged as removed. The user's **own** entry decides more: if the server gives the user another permission than the roster, says their access ended when the roster doesn't (or the other way round), or the roster doesn't list them, the vault stays closed with its own message, and "Rotate all keys" stops before changing anything. Users the roster lists but the server no longer does left, expired or declined: that is an unfinished removal, and the next rotation drops them (7.7).
  - Permission and access end changes update the roster and the `VaultMember` row in one request. A person whose `expiresAt` has passed gets no key, even if the server still lists them.
  - Removing one person from a vault moves them to `removed` in the same request, so from then on no manager's client gives them a key. If the roster changed on another device meanwhile, the client repeats the removal without a roster, because ending the access comes first, and the rotation records it.
  - When a manager's client sees that the server no longer lists someone on the roster (they left, declined, didn't answer in time or expired, or were removed from the family), it moves them to `removed` right away with `PUT /vaults/{id}/roster`, before it delivers any key. Coming back needs a new invitation from a manager.
- **Auto-confirm:** for convenience, a manager's client confirms pending members automatically on unlock when the roster check passes. The roster records the fingerprint verified at invite time, so any manager can confirm, not only the one who invited.
- **Checking a sealed key (recipient):** there is one way for a sealed key to enter the key ring, and it runs every check every time, whatever the key ring already holds:
  1. The vault isn't personal, and the granter's fingerprint isn't changed or rejected.
  2. The grant signature verifies with the granter's signing key for this user, vault and version.
  3. Neither the key version nor the roster version is lower than one already seen.
  4. The box opens for this vault ID and version. If the key of this version is already known, it must be the same key; a key already held is never replaced.
  5. The metadata opens and matches the vault (5.6). The roster opens, is signed as described above, lists the user, and lists the granter as `Manage` with the fingerprint of the keys that signed. For a new key version of a known vault, a roster signed by the granter whom the client doesn't know as a manager leads to the approval below.
  6. The user approved the granter, where that is needed (next point).

  A key that fails is wiped and the vault stays closed, with the reason shown.
- **Approval:** a valid signature only proves who signed, and the server can invent a person, their keys and a whole vault. So the client asks the user before accepting a key from a granter who isn't pinned, or a **new key version** of a known vault from someone who wasn't one of its recorded managers. The user compares fingerprints, accepts, or leaves the vault closed. Name and email come from the server, so only comparing fingerprints gives full protection. A new key version from a recorded manager with an unchanged fingerprint needs no prompt.
- **Known vaults:** for each vault that passes its checks, the client records in the `EncryptedContacts` blob the key version, the roster version, the vault key hash and the roster hash (5.5), and the managers with their fingerprints. A record only moves forward. It stays when the server stops listing the vault, or hiding a vault once would erase the memory. It is removed when the user leaves or deletes the vault, or, oldest first, when the records exceed 128 KiB. A record says the vault passed the checks, not that its key was good before these checks existed: a bad key accepted earlier looks like the user's own copy and can't be recognised.
- **Re-wrap on first use:** once every check passed, the recipient converts the sealed copy to a symmetric copy under their own AK. After that, they no longer depend on the granter's signature. If saving that copy fails, all checks run again at the next vault load.
- **Who can be invited:** existing accounts only, looked up by exact email. The lookup reveals whether an account exists, so it is rate-limited per user and audited. Family vaults accept only members of that family.
- **Family invitations** add someone to the **family**, not to vaults. An Admin invites by email (`FamilyInvitations`, hashed token). The invitee registers or logs in and accepts with a **confirmed** email that matches the invitation. From then on they are a family member, and each vault's `Manage` members add them to the vaults they should see (at least the default "Family" vault) with the flow above. When the Admin also manages those vaults, they can plan them in the invitation. After the invitee joined, the Admin's client **asks before it invites them**, showing the person, the vaults and the permissions. The server returns all three, so the client saves the invited email, the vaults and the permissions in `EncryptedContacts` when it sends the invitation, and offers only what matches. For an invitation without such a record, or with a different answer, the Admin chooses the vaults again. Only vaults of that family are offered, and the Admin compares fingerprints before giving access.
- **Personal vaults are never shared:** the client builds no invitation to one and delivers its key to nobody, whatever the server lists.
- **Rollback:** a malicious server can serve an older roster or an older key version of a vault. Clients remember the highest `RosterVersion` and `CurrentKeyVersion` they have seen for each vault, during the session and across sessions and devices through the known vaults, and reject lower ones. **Another key for a known version** is treated the same way: the key is wiped and the vault stays closed, with its own message.

### 7.7 Removing a member, leaving, expiry (revocation and rotation)

1. API deletes the `VaultMember` row **immediately** (the user loses server access at once), sets `Vaults.RotationPending = 1`, writes an audit log entry and notifies the vault's `Manage` members.
2. A `Manage` member's client performs the **rotation**: **immediately** if the remover is a manager (it is part of the same UI action), otherwise at the next unlock of any `Manage` member:
   1. 🔒 Generate VK version `n+1`.
   2. 🔒 For every item, **trashed items included**: **generate a new IK and re-encrypt the payload and its revisions**. Family vaults hold tens or hundreds of items, so this is cheap, and it means the removed user's cached IKs become useless.
   3. 🔒 Re-encrypt folder names, vault metadata and the **roster without the removed user**, who moves to its `removed` list. The manager signs the new roster (5.6).
   4. 🔒 Wrap VK `n+1` for every remaining member that is both on the server's list and in the roster (own copy under AK; others as sealed + signed grants). If the server lists a member the roster doesn't have, stop and warn (7.6).
      The removed user's ID is passed to the rotation. If the server **still lists** them, or anyone on the `removed` list or past their access end, the client stops, sends no key and names the person. This check runs again on every retry.
      If someone who would get the key was never pinned, the client asks first: compare fingerprints, keep them as they are, or remove them. Keeping pins them, so the question comes once. If their fingerprint changed or was rejected, it offers comparing or removing. A comparison is never required to change the key, so a person who can't be reached doesn't block it. A personal vault that lists anyone else is not rotated.
   5. Before building anything, the client compares the server's answer with what it remembers (7.6). An older key or roster version, or another key for a known version, stops the rotation and nothing is sent. It also stops when the contacts can't be read, because the memory is in them.
   6. 🔒 **A key change never destroys data.** Before it creates a key, the client opens everything the vault contains: item keys, payloads and all their versions (trashed items included), folder names and metadata. If anything doesn't open, or isn't under the current key version, it stops, sends nothing and lists what is damaged. Nobody can choose to continue anyway. A manager deletes or repairs the damaged entries on purpose, and until then the removal stays unfinished. Data that opens but has a format this app doesn't know is carried over unchanged.
   7. One request: `POST /vaults/{id}/rotate` with `expectedKeyVersion = n` and all of the above. This request can be large, so give this one endpoint a higher request size limit.
3. API validates **in one transaction**: caller is `Manage`; `expectedKeyVersion` matches; the request contains exactly one envelope per current member and exactly one re-encrypted entry per current item (trashed included), revision and folder; `RosterVersion` increases by exactly 1. Otherwise it rejects with 409 and the client retries. Then it bumps `CurrentKeyVersion` and clears `RotationPending`.
   🔒 Each client wipes the older vault keys and the item keys under them as soon as it has the new version: the rotating client right after the request, the others when the vault passes its checks (7.6) with the new key. It doesn't load an older version again in that session.
4. 🔒 **The client checks that it was saved.** It remembers the new versions and key hash, so the earlier state now counts as a rollback, then reads the vault again. The rotation is done only when the server returns the new key version, the user's own copy opens to the same key, and the vault passes its checks. After three reads without that, the client says it couldn't be confirmed. Either way the new versions, key hash and managers are saved in the known vaults.
5. 🔒 The client then shows "**Ana had access to these 23 items. Change these passwords at the actual services.**" Crypto cannot make someone forget a password they saw.

**Every removal changes the key**, also for someone the server calls invited or waiting for the key: the client doesn't rely on that status.

**Unfinished removals are worked out on the device.** `RotationPending` is only a hint: a removal also counts as unfinished when the roster lists someone the server doesn't, when someone's access end has passed, or when a person on the `removed` list may still hold the current key. A cleared flag therefore hides nothing from the managers.

Until the rotation, clients still read and write with the old key (the removed user has no server access anyway). They show a banner on the vault, and managers see a "Finish removing" action. It first shows **who will get the new key and who loses access**, and asks. The rotation then stops if the key holders differ from the people confirmed. Rotation is a defence against a removed user who later gets a database copy, so secrets saved before it completes are only as safe as the old key. That is why the remover's client rotates immediately when it can.

**The owner of a shared vault leaves** by handing it over. The owner is in the plaintext column and in the encrypted metadata, and clients refuse a vault where the two differ (5.6), so the server can't change the owner alone. 🔒 The leaving owner picks one of the managers that both the server and the signed roster list, and re-encrypts the metadata with the new owner. The leave request carries the new owner, the metadata, the key version and the row version. The API saves all of it with the removal, or nothing: 409 if the vault or its people changed meanwhile.

**Family-level removal** = remove the user from every vault of that family (each becomes `RotationPending`) + delete the `FamilyMember` row. Shared vaults owned by the removed user are unaffected; they are not family property.

### 7.8 Expiring access

Expiry is enforced **on every request**: authorization treats a `VaultMember` row with `ExpiresAt <= now` as absent. A background job (hosted service) then deletes those rows and marks the vaults `RotationPending`, exactly as in 7.7.

An **invitation to a vault** is open for 7 days. After that it can't be accepted, and the same job deletes it. The person never had the key, but managers' clients treat them like someone who declined (7.6): they move them to `removed`, so a late answer gets no key without a new invitation.

### 7.9 Moving and copying items

Moving covers "share this entry" and "stop sharing". Moving an item **out** of a vault takes it away from every member of that vault, so:

1. 🔒 Caller needs **`Manage` on the source vault** (every user has it on their personal vault) and `Edit` on the target.
2. 🔒 **Always re-key:** generate a new IK, re-encrypt the payload with it at `revision + 1`, and wrap it under the target VK with the target's AAD (`fam/v1/ik/{targetVaultId}/…`). Revisions are dropped: members of the old vault knew the old IK, and history should not follow the item to a new audience. The revision goes on counting, so an item that moves never looks older than it is (7.4).
3. `POST /items/{id}/move` with `targetVaultId`, `encryptedItemKey`, `itemKeyVaultKeyVersion`, `encryptedPayload` and the target `folderId` (or null). The API checks permissions, revision and key version, then updates `VaultId`, increments `Revision` and deletes the revisions atomically.

**Copying:** any member can copy an item into a vault where they have `Edit` ("Copy to…"). The copy is a new item with a new ID and a new IK; the original does not change. This is how `View` and `Edit` members keep their own copy. They can read the item anyway, so copying gives them nothing new.

### 7.10 Changing the master password

The master password unlocks the user's account, and through it **all vaults** the user has access to. There are **no per-vault passwords** (see 7.14). Changing it touches **one row**.

```mermaid
sequenceDiagram
    participant U as User
    participant C as Client
    participant A as API
    U->>C: current master password + new master password
    Note over C: verify current: decrypt EncryptedAccountKey with it<br/>check new: strength, ≠ current, ≠ login password (if asked)
    C->>A: step-up auth (re-enter login password, fresh within 5 min)
    Note over C: newSalt = random(16)<br/>MK' = Argon2id(MP', newSalt, client's built-in defaults)<br/>EncryptedAccountKey' = encrypt(MK', AK, aad)<br/>AuthK = crypto_kdf(AK)
    C->>A: PUT /account/keys/master-password {authKey, newSalt, newKdfParams, EncryptedAccountKey', expectedMasterPasswordVersion}
    Note over A: check step-up claim, auth key, KDF range, concurrency<br/>update UserKeys in one statement<br/>MasterPasswordVersion++ · audit log · email notification
    A-->>C: 204
```

The auth key (7.16) proves the client knows the current master password. Without it, anyone with the login password could overwrite `EncryptedAccountKey` with garbage and destroy the user's only copy of AK. The same request, with the same master password, raises KDF parameters silently on unlock (5.1).

What changes and what doesn't:

| Changes | Does **not** change |
|---|---|
| `KdfSalt`, KDF params (opportunity to raise them), `EncryptedAccountKey`, `MasterPasswordVersion` | AK, AuthK, key pairs, every vault key, every item, other members' access |

Consequences:

- Other devices that are **unlocked** keep working (AK did not change). On their next unlock, they need the new master password.
- **Limitation:** if an attacker already had the old master password **and** a copy of the old `UserKeys` row, they already know AK, and a password change alone does not lock them out. If compromise is suspected, the UI should offer **"Change master password and rotate all keys"** (7.12).
- The email notification ("your master password was changed") lets the real user react if they didn't do it.

### 7.11 Changing the login password (ASP.NET Identity)

Pure Identity, **no vault crypto involved**:

- Hashing: an **Argon2id `IPasswordHasher<ApplicationUser>`** replaces Identity's default PBKDF2 hasher, ideally at the client's default cost (64 MiB, 3 iterations), and never below the OWASP minimum (19 MiB, 2 iterations). Reason: users will sometimes reuse their master password as their login password despite the checks. A PBKDF2 hash would then be a far cheaper offline target than `EncryptedAccountKey`. Logins are rate-limited and the user base is small, so the server can afford it. At most `PasswordHashingConfig:MaxConcurrentHashes` (default 4) hashes run at once and `QueueLimit` (default 20) requests wait (8.1), so memory stays bounded under load; startup refuses a configuration whose peak (memory × concurrency) exceeds half of the available memory.
- Change: `UserManager.ChangePasswordAsync` → `UpdateSecurityStampAsync` → revoke all refresh tokens except the current one, at once also for their access tokens, and forget the other devices (8.1) → audit log + email notification.
- Forgot login password: standard Identity email reset token (`GeneratePasswordResetTokenAsync`), valid for **1 hour**, then revoke all refresh tokens and forget all devices. `POST /auth/forgot-password` always answers `202`, and the email leaves through the background outbox (8.1), so neither the answer nor its timing shows whether the account exists. This is safe because a reset only gives access to ciphertext: the vault still needs the master password, and nothing can be changed without the auth key (7.16).
- Change of account email: needs the auth key (7.16) and confirmation from the new address, plus a notification to the old one. An address that already has an account gets the same `202`; its owner receives a notice instead of a link. The confirmation checks the link before it says anything about the address, and ends every other session. The email is the reset channel for the login password, so someone holding only the login password must not be able to change it.
- Reuse check: login password ≠ master password is checked by the client at the first unlock after every login (7.2), so it also covers passwords set through the reset flow.

### 7.12 Full account key rotation (suspected compromise)

1. 🔒 Decrypt everything needed with the current keys.
2. 🔒 Generate new AK and new key pairs. Wrap AK under MK' (new master password, built-in KDF defaults). Derive the new AuthK'.
3. 🔒 Re-wrap the user's own copy of every VK under the new AK. Re-encrypt `EncryptedContacts` under it too, keeping the pins, the known vaults (7.6) and the seen item versions (7.4), with the next document version and the new versions, key hashes and managers of the vaults rotated in step 4.
4. 🔒 Compare every vault with what the client remembers, as in 7.7: an older state or another key stops everything. For every vault the user **manages**, perform a vault rotation (7.7), updating the user's own roster entry with the new fingerprint. The new roster is signed with the **old** signing key, which the other clients know, and the grants with the new one. The questions about people of 7.7 are asked here too. Vaults they don't manage are flagged `RotationPending` so their managers rotate them.
5. `POST /account/keys/rotate` with the **current** auth key, the new AuthK' and `expectedAccountKeyVersion`. API checks the self-signature, swaps everything in one transaction and bumps `AccountKeyVersion`.
6. Revoke all other sessions.

Other users now see a **changed fingerprint** for this user. In vaults the user doesn't manage, the roster entry still has the old fingerprint, so managers' clients show a warning and must re-verify (7.6) and update the roster before the next rotation can include the user.

### 7.13 Lost passwords

**Lost login password: no problem.** Standard Identity email reset (7.11). The vaults are untouched, because the login password plays no part in their encryption.

**Lost master password: the vaults are lost, with no workaround.** There is no recovery key, no escrow, no family-assisted recovery and no key reset. AK exists only under the master password, so nobody can get it back: not the user, not the server operator, not a family Owner. This is a deliberate decision; every recovery mechanism is also a way in for an attacker.

What that means in practice:

- The user can still log in (and reset the login password), but cannot unlock.
- Without the master password there is no auth key, so the user can **no longer change anything**: they cannot edit, delete or leave vaults, change keys, administer families or delete the account (7.15).
- **Personal vault:** stays in the database as unreadable ciphertext.
- **Shared and family vaults:** the other members keep their own copies of the key, so the vaults survive for them. Managers remove the user like any other member (7.7), except from a shared vault the user owns: its owner can't be removed (3.4), so the others move its items to a new vault. If the user was the **only `Manage` member**, nobody can manage that vault any more: members keep reading (and editing, with `Edit`) and can copy items into another vault. To avoid this, the client nudges managers of shared and family vaults to have **at least two `Manage` members**.
- The user can start over with a **new account**: under a different email, or under the same one after the administrator has deleted the old account (7.15).

Make this very clear at registration (7.1 step 3) and on the unlock screen ("Forgot your master password? It cannot be recovered.").

### 7.14 Why no per-vault passwords

Separate passwords per vault would multiply the offline-guessable secrets in the database, make sharing require exchanging passwords out-of-band, and break the "one master password, one key hierarchy" model. Access to a vault is controlled by **membership** (holding the VK), not by a password. If a user wants a vault that requires extra friction to open, add a client-side **re-prompt** (ask for the master password again before revealing items from that vault). It's a UX safeguard, not a crypto layer.

### 7.15 Account deletion

**An account cannot be deleted while any vault exists for that user.** The API enforces it: `DELETE /account` returns 409 (listing the vaults) while the user owns a vault (`OwnerUserId`) or has any `VaultMember` row. Removing a vault or a membership is a vault change, so it needs the master password (auth key, 7.16). Consequently a user who has lost the master password can't delete their account themselves (7.13). The administrator can, see below.

1. 🔒 While unlocked, the user (guided by the client's checklist, one step at a time):
   - hands over the shared vaults they own to another manager (7.7), or deletes them;
   - leaves every other vault. The **last `Manage` member** of a family vault must first hand `Manage` to someone else (or delete the vault);
   - transfers ownership of any family they own, or deletes it once it has no vaults left (3.4).
2. The final button runs, in this order:
   1. Step-up authentication (re-enter the login password), so a wrong password stops before anything is deleted.
   2. 🔒 `DELETE /vaults/{personalVaultId}` with the auth key. The personal vault goes **last**, because an account without it can't be unlocked any more (7.2).
   3. `DELETE /account` (step-up, auth-key exempt, 7.16).
3. API checks again, inside the transaction, that no vault or membership exists (409 with the list otherwise), then deletes, in one transaction: `FamilyMember` rows, `UserKeys`, `UserItemPreferences`, refresh tokens, the Identity user. Audit log entries keep the user ID but no personal data. The client ends the session.
4. **If step 2.3 fails** and the app locks before a retry, the next unlock finds no personal vault and offers to finish the deletion (7.2). No operator help is needed.
5. Purge from backups per the backup retention policy, and document that policy (`deploy/README.md`: 35 days).

**Deletion by the administrator.** For someone who lost the master password, a global administrator (8.1) can delete the account: `GET /users/deletion-preview` shows what would happen, `DELETE /users/{userId}` does it.

- **It needs both of the administrator's passwords:** the login password again (step-up) and the master password (auth key, 7.16). The role is read from the database on every call, not from the token.
- **The administrator must first confirm by phone or in person** that the request comes from that person. The API can't check this. An email isn't enough: whoever can read someone's email could have their vaults deleted.
- **Nothing that another person still uses is destroyed.** The API answers 409 and changes nothing while someone else has active, unexpired access to a shared vault the person owns, or to a family vault where the person is the only permanent manager. These people first copy what they need and leave.
- **Vaults that only this person can open are deleted:** the personal vault, and the vaults above without other active members. So is a family without other accepted members.
- **A family with other members gets a new owner**, whom the administrator chooses among them.
- **Every other vault is left** as in a normal removal (7.7): its managers are told, and their devices give it a new key.
- Everything runs in one transaction, with the same clean-up as step 3. The person gets an email. The audit entry (`AccountDeletedByAdministrator`) names the administrator.

This lets the administrator delete any account, but not read one.

### 7.16 Proving knowledge of the master password (auth key)

Logging in proves only the login password. There is no MFA, and the login password can be reset by email, so a logged-in session is trusted **for reading ciphertext only**. **Every request that changes anything** must also prove that the caller knows the master password. There is no recovery key, so AK can only be obtained by unlocking with the master password, and a key derived from AK is that proof:

- 🔒 `AuthK = crypto_kdf_derive_from_key(32, 1, "fam_auth", AK)` (libsodium contexts are exactly 8 characters).
- The server stores `AccountKeyAuthHash = SHA-256(AuthK)`. AuthK is a uniformly random 256-bit value, so a fast hash is enough and a database reader cannot use the hash. Compare with `CryptographicOperations.FixedTimeEquals`.
- The client sends AuthK in an `X-Auth-Key` header on **every state-changing request** (POST, PUT, PATCH, DELETE). This covers vaults, items, folders, trash, members, invitations (sending and accepting), rosters, rotations, families and family roles, favorites, `UserKeys` (master password change, KDF upgrade, key rotation, which also sends the new AuthK'), pinned contacts, and the account email.
- **Exempt**, as an explicit allow-list: registration (it sets the first AuthK), login, token refresh, logout, login password change and reset, email confirmation, step-up authentication (8.1), and account deletion (which is only possible once no vault is left, 7.15). Step-up only re-verifies the login password and changes no data; the actions it unlocks still need the auth key, so it adds a check and never replaces one.
- **Signing out other devices** (`DELETE /account/sessions/{id}`, `DELETE /account/sessions?except=current`) is **not** exempt: it needs the auth key like any other change. Someone who only has the login password can still sign out every other session by changing the login password, which is exempt and revokes all other refresh tokens (7.11).
- Implement it as **one check in the command pipeline**, with the allow-list next to it, not in each handler. That way a new endpoint can't forget it. A missing or wrong auth key returns 403. For large requests (8.1) the same check also runs before the body is read.
- A wrong auth key on a valid session means someone has the login password but not the master password: audit it and email the user.
- Background jobs (access expiry 7.8, trash purge after 30 days) run without it: they only carry out what a user set up earlier with their auth key. The clean-up of unconfirmed accounts (7.1) also runs without it: nobody ever signed in to them.
- `GET` requests don't need it: they return only ciphertext and metadata.
- AuthK is a long-lived secret: HTTPS only, never logged (exclude the header from request logging, 8.1), never persisted on the client. It changes only when AK changes (7.12), so after a suspected leak, rotate the account key.
- It is not a login factor: these endpoints still require the access token, and step-up authentication where 8.1 lists it.

---

## 8. Rules

### 8.1 Server (ASP.NET Core) must

- **Authorize every request against `VaultMember`**: no row, or an expired one (`ExpiresAt <= now`) = 404 (do not reveal the vault exists). Check `Edit`/`Manage` for writes, and `Manage` for membership changes, roster uploads, moving items out and deleting the vault. Check family role for family administration. Put these checks in **query filters/handlers**, not only in the UI.
- **Show only what the reader may know in activity lists:** IP address and user agent only for what the reader did themselves, never those of someone else. An entry about a family vault the reader can't open now, also because their access has just ended, keeps only the action, the actor and the time. An item moved between vaults names only the vault the reader is in.
- Accept only **family members** as members of a family vault.
- **Check the auth key** (7.16) on every state-changing request, except the explicit allow-list.
- Refuse account deletion while the user owns any vault or has any vault membership (7.15). Refuse family deletion while the family has vaults.
- Validate the **shape** of crypto blobs (version byte, exact lengths for wrapped keys, maximum size for payloads, e.g. 64 KiB), but never try to interpret them.
- Enforce the **KDF range** (5.1).
- Validate **key versions** on every write (`itemKeyVaultKeyVersion == CurrentKeyVersion`), also of the stored item on an edit, that `RosterVersion` increases by exactly 1, and the **completeness** of rotation requests (members, items including trashed ones, revisions, folders).
- Validate **references**: an item's folder and a folder's parent belong to the same vault, folders have no cycles, client-generated IDs are new (409 otherwise).
- **Verify the Ed25519 signatures** it can (self-signatures at registration and key rotation, grant signatures when a member is confirmed) and reject invalid ones. This is a sanity check against buggy clients; clients do their own verification.
- Use **optimistic concurrency** (`rowversion`) for items, vaults and user keys.
- Require **step-up authentication** (login password re-entered, e.g. ≤ 5 minutes ago, as a claim in the token) for: master password change, key rotation, account email change, account deletion (one's own, or someone else's as the administrator), family ownership transfer.
- There is **no MFA** (deliberate). Compensate on the login: minimum length 12 and a breached-password check, Identity lockout, rate limiting, confirmed email, and a notification on every new-device login.
- **Recognize a device by a secret, not by its description:** a successful sign-in leaves a random code in an `HttpOnly; Secure; SameSite=Strict` cookie, and the server stores only its hash together with the user ID. A sign-in without a known code is announced. The browser's name and the device name come from the client and are only shown. A device whose session is ended from elsewhere is forgotten, so it is announced again.
- **End sessions completely:** signing out ends the whole session, also with a token that was already replaced or during a refresh. Whatever ends a session clears its entry in the `SessionValidator` cache, so access tokens stop working at once. A session ends at most 90 days after its sign-in, however much it is used.
- **Put the values of emailed links after `#`**, so browsers don't send them to any server. The page keeps them in memory only and removes them from the address.
- Hash login passwords with **Argon2id** (7.11).
- **Rate-limit** `/auth/*` and user lookup by email (ASP.NET `RateLimiter`), and enable Identity **lockout**. IPv6 clients count per /64 network. `/auth` accepts only `application/json` of a limited size with exactly one printable ASCII `email`, so the limit per email can't be avoided.
- Let requests that hash a password **wait in a short queue without holding a thread** (`[HashesPassword]`, `PasswordHashingQueueMiddleware`), and answer `429` when it is full. The body is received first, so a slow sender can't keep a place.
- **Check large requests before reading them:** a request that may be larger than 1 MiB, by its stated length or else by its endpoint's limit, gets one of 2 places, one per user, and up to 10 requests wait for one; the rest get `429`. The auth key is checked before the body is read. A request that takes longer than 5 minutes is cut off, so a slow sender can't keep a place. This applies to every endpoint without extra code (`LargeRequestMiddleware`, `RequestLimitsConfig`).
- **Limit emails per user:** a command that sends email carries `[SendsEmail]`: 5 email changes, 30 invitations (vault and family together) and 60 of each other action an hour. After 200 emails in a day, invitations and email changes are refused until midnight UTC and the operator is told. Security emails, confirmations and password resets are never held back. The counters are in the database (`EmailCounters`), so a restart doesn't reset them. They are deleted by the daily maintenance job after they end. Emails are counted by the background outbox, not during the request, so the response time doesn't show whether an email was sent.
- **Let the operator confirm the settings** before people join: `GET /setting-checks` names every setting that isn't safe, and shows the address the API sees for the caller. It never returns secrets. Only the role `GlobalAdministrator` may call it.
- **Keep the administrator's role small:** `GlobalAdministrator` is given in the database, never by the app. It opens two things: the setting checks, and deleting the account of someone who lost the master password (7.15). It gives no keys, no vault contents and no other access to vaults, families or accounts. Looking up an account to delete shows the names and email addresses of the people in its families and affected vaults, and is audited as `UserLookup`.
- **Never log** request/response bodies of `/auth/*`, `/account/keys/*`, `/vaults/*/items` or `/vaults/*/rotate`, nor tokens, or the `Authorization` and `X-Auth-Key` headers.
- **Let no browser keep an answer:** every API response carries `Cache-Control: no-store`, so names, emails and ciphertext don't stay in the browser's cache. The API serves no pages and has a CSP of its own that allows nothing (`default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`).
- **Delete what isn't needed any more:** the daily maintenance job removes IP address, user agent and device name from audit entries after 90 days, audit entries after 12 months, and the rows of the technical log (`Logs` table) after 30 days. It also deletes family invitations, with the invited email address, once they can't be accepted any more; an accepted one 30 days after it was accepted (7.6). Logs kept outside the database need a retention period of their own.
- Send **email notifications** for: new device login, login/master password change, account email change (to both addresses), failed auth-key check, key rotation (account key; vault key: every other active member after a complete rotation), added to a family or vault, made the owner of a family or shared vault.
- Send email **after the change is saved and outside the request**: handlers queue messages, which are released only when the command succeeded and then sent by a background outbox. Response times then don't show whether an email was sent (registration and forgot-password email only existing accounts). Failed sends are logged without the body.
- Answer **unknown and existing emails the same way** on registration, login, forgot-password and email change (7.1, 7.2, 7.11). An invitation by user ID finds only confirmed accounts. Only the vault-member lookup by email reveals whether an account exists; it is rate-limited and audited (7.6).

### 8.2 Client (React) must

- Keep all crypto in one module (`src/crypto/`) on top of `libsodium-wrappers-sumo`. The **KDF defaults and range, AAD strings and signed-message formats are constants in that module**; never take them from the server.
- Run Argon2id in a Web Worker. Pad every plaintext before encryption (5.4).
- Keep keys and decrypted items **out of Redux / any store that devtools or persistence can see**. Hold keys in a module-scoped key ring object; components get decrypted view models only.
- **Never persist** the master password, MK, AK, AuthK, private keys, VKs, IKs or plaintext items: no `localStorage`, `sessionStorage`, `IndexedDB`, cookies or URL. The only value kept in browser storage is the highest version of the contacts document seen for each user ID (7.6), which isn't secret. If offline mode comes later, cache **ciphertext only**.
- On every vault open: check the roster's signature (5.6), compare the server's member list with the roster, and the vault's type and owner with its encrypted metadata. Reject a `RosterVersion` or key version lower than one already seen, in this session or recorded in the known vaults, and another key for a known version. Warn about any difference (7.6), and offer to finish a removal whenever the comparison shows one, whatever `RotationPending` says (7.7).
- Open only own copies of vault keys at unlock (7.2). Use a sealed vault key only after every check of 7.6, and never pin a person only because the server named them.
- Add nobody to a vault before the user compared fingerprints with them (7.6).
- Auto-lock and wipe keys (7.3). Use the default auto-lock and clipboard times when the server sends one outside the allowed range.
- Clear the clipboard ~30 s after copying a password, if it still holds that password. Browsers only allow it while the page has focus: if the user is in another window by then, clear it as soon as they come back. If the browser refuses, say so and offer a button. Until then keep only a keyed hash of the copied value, not the value.
- Strict **Content Security Policy** (`default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; require-trusted-types-for 'script'; trusted-types family-vault-worker-url`), no third-party scripts/analytics/fonts from CDNs, keep exact versions in `package.json`, `min-release-age` in `.npmrc` and `npm ci` with the lockfile. `'unsafe-inline'` is for styles only, because CSS-in-JS libraries inject `<style>` tags; it does not allow inline scripts. Trusted Types makes the browser block raw HTML strings written into the page (`innerHTML` and similar), the usual XSS entry point. `trusted-types` names the only policy that may create script URLs.
- Write no error details from the API to the browser's console.
- Generate passwords with `randombytes_uniform`, never `Math.random`.

---

## 9. Baseline settings

| Area | Setting |
|---|---|
| Login password | At least 12 characters, checked against breached passwords (Have I Been Pwned, only the first five characters of the hash leave the API) |
| Server key | 32 random bytes, from Azure Key Vault if one is configured, else from the configuration. Backed up apart from the database (5.7) |
| Lockout | 5 wrong attempts lock sign-in for 15 minutes. Email confirmation is required, with the login password. Unconfirmed accounts are deleted after 3 days |
| Login password hash | Argon2id (7.11) |
| Secrets | User-secrets locally, environment variables or a key vault when deployed. Never in `appsettings.json`. New ones for every environment |
| CORS | Exact front-end origins, `https` outside Development |
| Access token | 10 minutes (5 to 15 allowed), in memory only |
| Refresh token | Random and opaque, stored hashed, replaced on every use with reuse detection, in an `HttpOnly; Secure; SameSite=Strict` cookie. Its session ends after at most 90 days |
| Device code | 32 random bytes in an `HttpOnly; Secure; SameSite=Strict` cookie, stored as SHA-256 with the user ID. It only decides whether a sign-in is announced; it never replaces the password |
| Error answers | A generic message with a correlation ID. Details only in Development |
| Headers | HSTS, CSP (8.2 for the web app, 8.1 for the API), `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`. The API also sends `Cache-Control: no-store` |

---

## 10. Decisions

| Topic | Decision |
|---|---|
| Passwords | Two: one to sign in, one for the vault (7.11) |
| Comparing fingerprints | Required before adding anyone to a vault, whatever the permission. Not required to change a key (7.6, 7.7) |
| Secret Key on each device, needed with the master password | No: people would have to keep it safe, and could lose it. The server key protects a stolen database instead (5.7) |
| Clients | A website now, a mobile app later. No desktop app or browser extension |
| Lost master password | No recovery of any kind (7.13). The administrator can delete such an account, but nothing that others still use (7.15) |
| MFA | None. The login password only gives read access to ciphertext; every change needs the auth key (7.16) |
| Family names | Readable by the server |
| Item history | 10 revisions per item |
| Padding | 256-byte blocks (5.4) |
| Login password hashing cost | 64 MiB and 3 iterations if memory allows, never below 19 MiB and 2 iterations (7.11) |
| Offline access | Not available. If added: ciphertext only |
| Attachments | Not available. If added: one encrypted blob each, with its own key under the item key |
| Independent cryptographic review | **Required** before real family data is stored |

## References

- [RFC 9106: Argon2](https://www.rfc-editor.org/rfc/rfc9106.html)
- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [libsodium documentation](https://doc.libsodium.org/)
- [Bitwarden Security Whitepaper](https://bitwarden.com/help/bitwarden-security-white-paper/) (organizations, invite/accept/confirm)
- [1Password Security Design](https://1passwordstatic.com/files/security/1password-white-paper.pdf) (per-vault keys)
