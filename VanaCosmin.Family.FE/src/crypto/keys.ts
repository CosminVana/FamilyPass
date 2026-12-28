import { normalizeGuid } from './aad';
import { toHex, utf8Encode } from './codec';
import { AUTH_KDF_CONTEXT, AUTH_KDF_SUBKEY_ID, KEY_LENGTH } from './constants';
import { CryptoError } from './errors';
import { randomBytes } from './random';
import { getSodium } from './sodium';

export const generateAccountKey = () => randomBytes(KEY_LENGTH);
export const generateVaultKey = () => randomBytes(KEY_LENGTH);
export const generateItemKey = () => randomBytes(KEY_LENGTH);

export interface EncryptionKeyPair {
  publicKey: Uint8Array;
  privateKey: Uint8Array;
}

export interface SigningKeyPair {
  publicKey: Uint8Array;
  seed: Uint8Array;
  secretKey: Uint8Array;
}

export function generateEncryptionKeyPair(): EncryptionKeyPair {
  const { publicKey, privateKey } = getSodium().crypto_box_keypair();
  return { publicKey, privateKey };
}

export function encryptionPublicKey(privateKey: Uint8Array): Uint8Array {
  return getSodium().crypto_scalarmult_base(privateKey);
}

export function generateSigningKeyPair(): SigningKeyPair {
  return signingKeyPairFromSeed(randomBytes(KEY_LENGTH));
}

export function signingKeyPairFromSeed(seed: Uint8Array): SigningKeyPair {
  if (seed.length !== KEY_LENGTH) throw new CryptoError('Seed must be 32 bytes.');
  const { publicKey, privateKey } = getSodium().crypto_sign_seed_keypair(seed);
  return { publicKey, seed, secretKey: privateKey };
}

export function vaultKeyHash(vaultId: string, version: number, vaultKey: Uint8Array): string {
  if (vaultKey.length !== KEY_LENGTH) throw new CryptoError('Vault key must be 32 bytes.');
  const label = utf8Encode(`fam/v1/vkh/${normalizeGuid(vaultId)}/${version}/`);
  const input = new Uint8Array(label.length + KEY_LENGTH);
  input.set(label, 0);
  input.set(vaultKey, label.length);
  try {
    return toHex(getSodium().crypto_generichash(32, input, null));
  } finally {
    getSodium().memzero(input);
  }
}

export function deriveAuthKey(accountKey: Uint8Array): Uint8Array {
  if (accountKey.length !== KEY_LENGTH) throw new CryptoError('Account key must be 32 bytes.');
  return getSodium().crypto_kdf_derive_from_key(
    KEY_LENGTH,
    AUTH_KDF_SUBKEY_ID,
    AUTH_KDF_CONTEXT,
    accountKey,
  );
}
