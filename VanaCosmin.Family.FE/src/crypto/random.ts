import { getSodium } from './sodium';

export function randomBytes(length: number): Uint8Array {
  return getSodium().randombytes_buf(length);
}

export function randomUniform(upperBound: number): number {
  if (!Number.isInteger(upperBound) || upperBound < 1 || upperBound > 0xffffffff) {
    throw new RangeError('upperBound must be an integer between 1 and 2^32-1.');
  }
  return getSodium().randombytes_uniform(upperBound);
}
