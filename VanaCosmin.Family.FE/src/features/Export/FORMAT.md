# Export file format (P8)

The export is built on the user's device; the server never sees it. Three formats exist. A future import reads the
same documents (`decryptExport` in `formats.ts` already opens the encrypted one).

## Plain JSON (`family-vault-YYYY-MM-DD.json`)

```json
{
  "format": "family-vault-export",
  "version": 1,
  "exportedAt": "2026-12-27T09:30:00.000Z",
  "items": [
    {
      "vault": "My vault",
      "folder": "Streaming",
      "type": "login",
      "title": "Netflix",
      "username": "family@example.com",
      "password": "…",
      "urls": ["https://netflix.com"],
      "notes": "",
      "customFields": [{ "name": "PIN", "value": "1234", "hidden": true }],
      "totpSecret": null,
      "favorite": false,
      "updatedAt": "2026-12-01T10:00:00Z"
    }
  ]
}
```

- `type` is `login`, `note` or `card` (the item payload schema, SECURITY-GUIDE.md 5.4).
- `folder` is the folder's name (null at the vault's top level); folder nesting isn't exported.
- Items that couldn't be decrypted aren't exported.

## Encrypted JSON (`family-vault-YYYY-MM-DD-encrypted.json`)

```json
{
  "format": "family-vault-export-encrypted",
  "version": 1,
  "kdf": { "algorithm": "argon2id", "memoryKiB": 65536, "iterations": 3, "salt": "<base64, 16 bytes>" },
  "cipher": "xchacha20poly1305",
  "data": "<base64>"
}
```

- Key = Argon2id(file password NFKC-normalized as UTF-8, salt, memoryKiB, iterations), 32 bytes, parallelism 1
  (libsodium `crypto_pwhash`, `ALG_ARGON2ID13`). The parameters are the app's built-in defaults when the file is made;
  a reader must refuse parameters outside the 5.1 range.
- `data` is the 5.2 blob (`0x01` ‖ 24-byte nonce ‖ ciphertext ‖ 16-byte tag) of the padded (5.4) plain JSON document
  above, AAD `0x01` ‖ `fam/v1/export/1`.

## CSV (`family-vault-YYYY-MM-DD.csv`)

RFC 4180, UTF-8, CRLF line ends, one header row:
`vault,folder,type,title,username,password,urls,notes,fields,totp,favorite,updated`.
URLs are one per line in their cell; custom fields are `name: value` lines; `favorite` is `yes`/`no`. A cell that
starts with `=`, `+`, `-`, `@`, tab or carriage return is prefixed with `'` so spreadsheets don't run it as a formula.
