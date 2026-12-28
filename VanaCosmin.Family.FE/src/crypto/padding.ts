import { decrypt, encrypt } from './aead';
import { utf8Decode, utf8Encode } from './codec';
import { PADDING_BLOCK } from './constants';
import { CryptoError } from './errors';
import { getSodium } from './sodium';

export function pad(plaintext: Uint8Array): Uint8Array {
  return getSodium().pad(plaintext, PADDING_BLOCK);
}

export function unpad(padded: Uint8Array): Uint8Array {
  try {
    return getSodium().unpad(padded, PADDING_BLOCK);
  } catch {
    throw new CryptoError('Invalid padding.');
  }
}

export function encryptJson(key: Uint8Array, value: unknown, aad: string): Uint8Array {
  const padded = pad(utf8Encode(JSON.stringify(value)));
  try {
    return encrypt(key, padded, aad);
  } finally {
    getSodium().memzero(padded);
  }
}

export function decryptJson<T>(key: Uint8Array, blob: Uint8Array, aad: string): T {
  const padded = decrypt(key, blob, aad);
  try {
    return JSON.parse(utf8Decode(unpad(padded))) as T;
  } finally {
    getSodium().memzero(padded);
  }
}
