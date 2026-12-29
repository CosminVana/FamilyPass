import { describe, expect, it } from 'vitest';

import { type KnownVault, managersOf } from '~/crypto';
import { TEST_OTHER_USER_ID, TEST_USER_ID, TEST_VAULT_ID } from '~/test/crypto';

import { mergeKnownVaults } from '../knownVaults';

const OTHER_VAULT = '99999999-8888-4777-8666-555555555555';
const record = (overrides: Partial<KnownVault> = {}): KnownVault => ({
  keyVersion: 2,
  rosterVersion: 5,
  keyHash: 'aa',
  managers: { [TEST_USER_ID]: 'fp' },
  rosterHash: 'cc',
  ...overrides,
});
const one = (vault: KnownVault, id = TEST_VAULT_ID) => new Map([[id, vault]]);

describe('mergeKnownVaults', () => {
  it('records a vault the first time it passes its checks', () => {
    expect(mergeKnownVaults(new Map(), one(record()))).toEqual(one(record()));
  });

  it('has nothing to save when nothing changed', () => {
    expect(mergeKnownVaults(one(record()), one(record()))).toBeUndefined();
  });

  it.each([
    ['a new key version', { keyVersion: 3, rosterVersion: 6, keyHash: 'bb' }],
    ['a changed member list', { rosterVersion: 6, managers: { [TEST_OTHER_USER_ID]: 'fp2' } }],
  ])('follows %s', (_, change) => {
    expect(mergeKnownVaults(one(record()), one(record(change)))).toEqual(one(record(change)));
  });

  it.each([
    ['an older key', { keyVersion: 1, rosterVersion: 6 }],
    ['an older member list', { rosterVersion: 4 }],
    ['an older member list under a newer key', { keyVersion: 3, rosterVersion: 4 }],
    ['another key for the same version', { rosterVersion: 6, keyHash: 'bb' }],
  ])('never goes back to %s', (_, change) => {
    expect(mergeKnownVaults(one(record()), one(record(change)))).toBeUndefined();
  });

  it('keeps the record of a vault the server stopped listing', () => {
    const merged = mergeKnownVaults(one(record(), OTHER_VAULT), one(record()));

    expect(merged?.get(OTHER_VAULT)).toEqual(record());
  });

  it('drops only unlisted vaults, oldest first, when the document gets too big', () => {
    const stored = new Map([
      ['old', record()],
      ['newer', record()],
    ]);
    const bytes = JSON.stringify([
      ['newer', record()],
      [TEST_VAULT_ID, record()],
    ]).length;

    expect([...mergeKnownVaults(stored, one(record()), bytes)!.keys()]).toEqual([
      'newer',
      TEST_VAULT_ID,
    ]);
    expect([...mergeKnownVaults(stored, one(record()), 1)!.keys()]).toEqual([TEST_VAULT_ID]);
  });
});

describe('managersOf', () => {
  it('keeps only managers, by lower-case ID', () => {
    expect(
      managersOf([
        { userId: TEST_OTHER_USER_ID.toUpperCase(), permission: 'manage', fingerprint: 'fp-1' },
        { userId: TEST_USER_ID, permission: 'edit', fingerprint: 'fp-2' },
      ]),
    ).toEqual({ [TEST_OTHER_USER_ID]: 'fp-1' });
  });
});
