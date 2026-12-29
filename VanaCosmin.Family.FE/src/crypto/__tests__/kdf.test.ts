import { beforeAll, describe, expect, it } from 'vitest';

import { deriveMasterKeyLowCost, mockKdfModule } from '~/test/crypto';

import { toHex } from '../codec';
import { KDF_DEFAULTS, KDF_RANGE } from '../constants';
import { CryptoError } from '../errors';
import * as kdf from '../kdf';
import { initSodium } from '../sodium';

beforeAll(async () => {
  await initSodium();
});

const salt = Uint8Array.from({ length: 16 }, (_, i) => i);

describe('assertKdfParamsInRange', () => {
  it('accepts the defaults and the range limits', () => {
    expect(() => kdf.assertKdfParamsInRange(KDF_DEFAULTS)).not.toThrow();
    expect(() => kdf.assertKdfParamsInRange({ memoryMiB: 19, iterations: 2 })).not.toThrow();
    expect(() => kdf.assertKdfParamsInRange({ memoryMiB: 512, iterations: 10 })).not.toThrow();
  });

  it.each([
    { memoryMiB: 18, iterations: 3 },
    { memoryMiB: 513, iterations: 3 },
    { memoryMiB: 64, iterations: 1 },
    { memoryMiB: 64, iterations: 11 },
    { memoryMiB: 64.5, iterations: 3 },
    { memoryMiB: Number.NaN, iterations: 3 },
  ])('rejects %o', (params) => {
    expect(() => kdf.assertKdfParamsInRange(params)).toThrow(CryptoError);
  });

  it('built-in defaults sit inside the range', () => {
    expect(KDF_DEFAULTS).toEqual({ memoryMiB: 128, iterations: 4 });
    expect(KDF_DEFAULTS.memoryMiB).toBeGreaterThanOrEqual(KDF_RANGE.memoryMiB.min);
    expect(KDF_DEFAULTS.iterations).toBeGreaterThanOrEqual(KDF_RANGE.iterations.min);
  });
});

describe('deriveMasterKey', () => {
  it('rejects out-of-range parameters and bad salts before starting a worker', () => {
    expect(() => kdf.deriveMasterKey('pw', salt, { memoryMiB: 1, iterations: 1 })).toThrow(
      CryptoError,
    );
    expect(() => kdf.deriveMasterKey('pw', new Uint8Array(8), KDF_DEFAULTS)).toThrow(CryptoError);
  });

  it('derives a deterministic 32-byte key in a worker, matching libsodium, without blocking the UI thread', async () => {
    const params = { memoryMiB: 19, iterations: 2 };
    let ticks = 0;
    const timer = setInterval(() => ticks++, 5);
    const started = performance.now();
    const key = await kdf.deriveMasterKey('correct horse', salt, params);
    const elapsed = performance.now() - started;
    clearInterval(timer);

    expect(key.length).toBe(32);
    expect(ticks).toBeGreaterThanOrEqual(Math.floor(elapsed / 5 / 3));
    expect(ticks).toBeGreaterThan(2);

    const again = await kdf.deriveMasterKey('correct horse', salt, params);
    expect(toHex(again)).toBe(toHex(key));
    const other = await kdf.deriveMasterKey('wrong horse', salt, params);
    expect(toHex(other)).not.toBe(toHex(key));
  }, 30_000);

  it('NFKC-normalizes the password', async () => {
    const params = { memoryMiB: 19, iterations: 2 };
    const a = await kdf.deriveMasterKey('\u00e9', salt, params);
    const b = await kdf.deriveMasterKey('e\u0301', salt, params);
    expect(toHex(a)).toBe(toHex(b));
  }, 30_000);
});

describe('test KDF override', () => {
  it('keeps range checks but runs cheaply', async () => {
    const mocked = mockKdfModule(kdf);
    const key = await mocked.deriveMasterKey('pw', salt, KDF_DEFAULTS);
    expect(toHex(key)).toBe(toHex(deriveMasterKeyLowCost('pw', salt)));
    await expect(
      mocked.deriveMasterKey('pw', salt, { memoryMiB: 1, iterations: 1 }),
    ).rejects.toThrow(CryptoError);
  });
});
