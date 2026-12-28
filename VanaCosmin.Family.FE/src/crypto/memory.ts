import { getSodium } from './sodium';

export function wipe(...buffers: (Uint8Array | undefined)[]): void {
  const sodium = getSodium();
  for (const buffer of buffers) if (buffer) sodium.memzero(buffer);
}
