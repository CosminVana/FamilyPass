import { normalizeGuid } from './aad';
import { KEY_LENGTH, SEALED_PLAINTEXT_LENGTH, SEALED_VAULT_KEY_LENGTH } from './constants';
import { CryptoError } from './errors';
import { getSodium } from './sodium';

export function guidToBytes(guid: string): Uint8Array {
  const hex = normalizeGuid(guid).replaceAll('-', '');
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

export function bytesToGuid(bytes: Uint8Array): string {
  if (bytes.length !== 16) throw new CryptoError('A GUID is 16 bytes.');
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function sealVaultKey(
  vaultId: string,
  vaultKeyVersion: number,
  vaultKey: Uint8Array,
  recipientEncPublicKey: Uint8Array,
): Uint8Array {
  if (vaultKey.length !== KEY_LENGTH) throw new CryptoError('Vault key must be 32 bytes.');
  if (!Number.isInteger(vaultKeyVersion) || vaultKeyVersion < 0 || vaultKeyVersion > 0xffffffff) {
    throw new CryptoError('Invalid vault key version.');
  }
  const plaintext = new Uint8Array(SEALED_PLAINTEXT_LENGTH);
  plaintext.set(guidToBytes(vaultId), 0);
  new DataView(plaintext.buffer).setUint32(16, vaultKeyVersion, false);
  plaintext.set(vaultKey, 20);
  try {
    return getSodium().crypto_box_seal(plaintext, recipientEncPublicKey);
  } finally {
    getSodium().memzero(plaintext);
  }
}

export function openVaultKey(
  sealed: Uint8Array,
  encPublicKey: Uint8Array,
  encPrivateKey: Uint8Array,
  expectedVaultId: string,
  expectedVaultKeyVersion: number,
): Uint8Array {
  if (sealed.length !== SEALED_VAULT_KEY_LENGTH)
    throw new CryptoError('Invalid sealed vault key length.');
  const sodium = getSodium();
  let plaintext: Uint8Array;
  try {
    plaintext = sodium.crypto_box_seal_open(sealed, encPublicKey, encPrivateKey);
  } catch {
    throw new CryptoError('Could not open the sealed vault key.');
  }
  try {
    if (plaintext.length !== SEALED_PLAINTEXT_LENGTH)
      throw new CryptoError('Invalid sealed plaintext.');
    const vaultId = bytesToGuid(plaintext.subarray(0, 16));
    const version = new DataView(plaintext.buffer, plaintext.byteOffset).getUint32(16, false);
    if (vaultId !== normalizeGuid(expectedVaultId))
      throw new CryptoError('Sealed key is for another vault.');
    if (version !== expectedVaultKeyVersion)
      throw new CryptoError('Sealed key has an unexpected version.');
    return plaintext.slice(20);
  } finally {
    sodium.memzero(plaintext);
  }
}
