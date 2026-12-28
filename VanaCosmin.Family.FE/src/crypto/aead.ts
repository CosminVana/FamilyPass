import { utf8Encode } from './codec';
import { FORMAT_VERSION, KEY_LENGTH, MIN_BLOB_LENGTH, NONCE_LENGTH } from './constants';
import { CryptoError } from './errors';
import { randomBytes } from './random';
import { getSodium } from './sodium';

function buildAad(version: number, context: string): Uint8Array {
  const text = utf8Encode(context);
  const aad = new Uint8Array(1 + text.length);
  aad[0] = version;
  aad.set(text, 1);
  return aad;
}

function assertKey(key: Uint8Array) {
  if (key.length !== KEY_LENGTH) throw new CryptoError('Key must be 32 bytes.');
}

export function encrypt(key: Uint8Array, plaintext: Uint8Array, aad: string): Uint8Array {
  assertKey(key);
  const sodium = getSodium();
  const nonce = randomBytes(NONCE_LENGTH);
  const ciphertext = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    plaintext,
    buildAad(FORMAT_VERSION, aad),
    null,
    nonce,
    key,
  );
  const blob = new Uint8Array(1 + NONCE_LENGTH + ciphertext.length);
  blob[0] = FORMAT_VERSION;
  blob.set(nonce, 1);
  blob.set(ciphertext, 1 + NONCE_LENGTH);
  return blob;
}

export function decrypt(key: Uint8Array, blob: Uint8Array, aad: string): Uint8Array {
  assertKey(key);
  if (blob.length < MIN_BLOB_LENGTH) throw new CryptoError('Ciphertext is too short.');
  const version = blob[0];
  if (version !== FORMAT_VERSION)
    throw new CryptoError(`Unsupported ciphertext version ${version}.`);
  const nonce = blob.subarray(1, 1 + NONCE_LENGTH);
  const ciphertext = blob.subarray(1 + NONCE_LENGTH);
  try {
    return getSodium().crypto_aead_xchacha20poly1305_ietf_decrypt(
      null,
      ciphertext,
      buildAad(version, aad),
      nonce,
      key,
    );
  } catch {
    throw new CryptoError('Decryption failed.');
  }
}
