import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  aadAccountKey,
  decrypt,
  fromBase64,
  KDF_DEFAULTS,
  type KdfParams,
  keyRing,
} from '~/crypto';
import {
  deriveMasterKeyLowCost,
  makeTestAccount,
  TEST_USER_ID,
  unlockTestKeyRing,
} from '~/test/crypto';

import { buildMasterPasswordWrap, needsKdfUpgrade } from '../masterPasswordWrap';

const NEW_PASSWORD = 'lantern-orbit-velvet-ninety';
const OLD_PASSWORD = 'harbor-maple-quartz-seventy';

const lowCost = vi.fn((password: string, salt: Uint8Array, params: KdfParams) => {
  void params;
  return Promise.resolve(deriveMasterKeyLowCost(password, salt));
});

const opens = (password: string, wrap: { newSalt: string; encryptedAccountKey: string }) => {
  try {
    return decrypt(
      deriveMasterKeyLowCost(password, fromBase64(wrap.newSalt)),
      fromBase64(wrap.encryptedAccountKey),
      aadAccountKey(TEST_USER_ID, 1),
    );
  } catch {
    return undefined;
  }
};

describe('buildMasterPasswordWrap', () => {
  beforeEach(async () => {
    await unlockTestKeyRing();
    lowCost.mockClear();
  });
  afterEach(() => keyRing.lock());

  it('derives with the built-in defaults and a new 16-byte salt, never server parameters', async () => {
    const wrap = await buildMasterPasswordWrap(NEW_PASSWORD, 4, lowCost);

    expect(lowCost).toHaveBeenCalledOnce();
    expect(lowCost.mock.calls[0][2]).toEqual(KDF_DEFAULTS);
    expect(fromBase64(wrap.newSalt)).toHaveLength(16);
    expect(wrap.kdfMemoryKiB).toBe(KDF_DEFAULTS.memoryMiB * 1024);
    expect(wrap.kdfIterations).toBe(KDF_DEFAULTS.iterations);
    expect(wrap.expectedMasterPasswordVersion).toBe(4);
  });

  it('uses a fresh salt for every wrap', async () => {
    const first = await buildMasterPasswordWrap(NEW_PASSWORD, 1, lowCost);
    const second = await buildMasterPasswordWrap(NEW_PASSWORD, 1, lowCost);

    expect(first.newSalt).not.toBe(second.newSalt);
    expect(first.encryptedAccountKey).not.toBe(second.encryptedAccountKey);
  });

  it('wraps the same account key: the new password opens it, the old one does not', async () => {
    const wrap = await buildMasterPasswordWrap(NEW_PASSWORD, 1, lowCost);

    expect(fromBase64(wrap.encryptedAccountKey)).toHaveLength(73);
    expect(opens(NEW_PASSWORD, wrap)).toEqual(makeTestAccount().accountKey);
    expect(opens(OLD_PASSWORD, wrap)).toBeUndefined();
  });

  it('wipes the new master key', async () => {
    let masterKey: Uint8Array | undefined;
    await buildMasterPasswordWrap(NEW_PASSWORD, 1, (password, salt) => {
      masterKey = deriveMasterKeyLowCost(password, salt);
      return Promise.resolve(masterKey);
    });

    expect(masterKey?.every((byte) => byte === 0)).toBe(true);
  });

  it('needs an unlocked key ring', async () => {
    keyRing.lock();

    await expect(buildMasterPasswordWrap(NEW_PASSWORD, 1, lowCost)).rejects.toThrow();
  });
});

describe('needsKdfUpgrade', () => {
  const stored = (memoryMiB: number, iterations: number) => ({
    kdfMemoryKiB: memoryMiB * 1024,
    kdfIterations: iterations,
  });

  it('is false at the defaults', () => {
    expect(needsKdfUpgrade(stored(KDF_DEFAULTS.memoryMiB, KDF_DEFAULTS.iterations))).toBe(false);
  });

  it('is true below the defaults', () => {
    expect(needsKdfUpgrade(stored(19, 2))).toBe(true);
    expect(needsKdfUpgrade(stored(KDF_DEFAULTS.memoryMiB, 2))).toBe(true);
  });

  it('is true once the client default is raised to 128 MiB', () => {
    expect(needsKdfUpgrade(stored(64, 3), { memoryMiB: 128, iterations: 3 })).toBe(true);
  });

  it('never weakens a stronger axis', () => {
    expect(needsKdfUpgrade(stored(256, 2), { memoryMiB: 64, iterations: 3 })).toBe(false);
    expect(needsKdfUpgrade(stored(64, 5), { memoryMiB: 128, iterations: 3 })).toBe(false);
    expect(needsKdfUpgrade(stored(128, 3), { memoryMiB: 64, iterations: 3 })).toBe(false);
  });
});
