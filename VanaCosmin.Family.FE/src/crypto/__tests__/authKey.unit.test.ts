import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AUTH_KEY_HEADER, deriveAuthKey, fromBase64, getAuthKeyHeader, keyRing } from '~/crypto';
import { getSodium } from '~/crypto/sodium';
import { makeTestAccount, unlockTestKeyRing } from '~/test/crypto';

beforeAll(() => unlockTestKeyRing().then(() => keyRing.lock()));

afterEach(() => {
  keyRing.lock();
  vi.restoreAllMocks();
});

describe('getAuthKeyHeader', () => {
  it('is AuthK, derived from AK, as base64', async () => {
    await unlockTestKeyRing();

    const expected = deriveAuthKey(makeTestAccount().accountKey);

    expect(fromBase64(getAuthKeyHeader())).toEqual(expected);
    expect(fromBase64(getAuthKeyHeader())).toHaveLength(32);
    expect(AUTH_KEY_HEADER).toBe('X-Auth-Key');
  });

  it('is stable while unlocked and differs per account', async () => {
    await unlockTestKeyRing('alice');
    const alice = getAuthKeyHeader();
    expect(getAuthKeyHeader()).toBe(alice);

    await unlockTestKeyRing('bob');

    expect(getAuthKeyHeader()).not.toBe(alice);
  });

  it('is not available while the key ring is locked', () => {
    expect(() => getAuthKeyHeader()).toThrow(/locked/);
  });

  it('hands out copies, so wiping one never damages the key ring', async () => {
    await unlockTestKeyRing();

    const copy = keyRing.authKey();
    copy.fill(0);

    expect(fromBase64(getAuthKeyHeader())).toEqual(deriveAuthKey(makeTestAccount().accountKey));
  });

  it('is wiped on lock', async () => {
    await unlockTestKeyRing();
    const memzero = vi.spyOn(getSodium(), 'memzero');

    keyRing.lock();

    expect(memzero).toHaveBeenCalledTimes(5);
    expect(() => getAuthKeyHeader()).toThrow(/locked/);
  });
});
