import { CryptoError } from './errors';
import { getSodium } from './sodium';

export function toBase64(bytes: Uint8Array): string {
  const sodium = getSodium();
  return sodium.to_base64(bytes, sodium.base64_variants.ORIGINAL);
}

export function fromBase64(text: string): Uint8Array {
  const sodium = getSodium();
  try {
    return sodium.from_base64(text, sodium.base64_variants.ORIGINAL);
  } catch {
    throw new CryptoError('Invalid base64.');
  }
}

export function toHex(bytes: Uint8Array): string {
  return getSodium().to_hex(bytes);
}

export function utf8Encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
