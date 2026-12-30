import { getSodium } from './sodium';

const DIGEST_LENGTH = 32;

export function textMatcher(text: string): (candidate: string) => boolean {
  const sodium = getSodium();
  const key = sodium.randombytes_buf(DIGEST_LENGTH);
  const digest = (value: string) => sodium.crypto_generichash(DIGEST_LENGTH, value, key);
  const expected = digest(text);
  return (candidate) => sodium.memcmp(expected, digest(candidate));
}
