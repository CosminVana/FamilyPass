import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TEST_OTHER_USER_ID, TEST_USER_ID } from '~/test/crypto';

import { rememberContactsVersion, seenContactsVersion } from '../seenContacts';

let device: Map<string, string>;

beforeEach(() => {
  device = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => device.get(key) ?? null,
    setItem: (key: string, value: string) => device.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the contacts version a device has seen', () => {
  it('starts at zero and only goes up, for each user', () => {
    expect(seenContactsVersion(TEST_USER_ID)).toBe(0);

    rememberContactsVersion(TEST_USER_ID, 4);
    rememberContactsVersion(TEST_USER_ID, 3);

    expect(seenContactsVersion(TEST_USER_ID)).toBe(4);
    expect(seenContactsVersion(TEST_OTHER_USER_ID)).toBe(0);
  });

  it('stores nothing but the number', () => {
    rememberContactsVersion(TEST_USER_ID, 4);

    expect([...device.values()]).toEqual(['4']);
  });

  it.each(['', 'x', '-3', '1.5', 'Infinity'])('ignores the damaged value "%s"', (value) => {
    rememberContactsVersion(TEST_USER_ID, 4);
    device.set([...device.keys()][0], value);

    expect(seenContactsVersion(TEST_USER_ID)).toBe(0);
  });

  it('works without storage', () => {
    vi.stubGlobal('localStorage', undefined);

    expect(() => rememberContactsVersion(TEST_USER_ID, 4)).not.toThrow();
    expect(seenContactsVersion(TEST_USER_ID)).toBe(0);
  });
});
