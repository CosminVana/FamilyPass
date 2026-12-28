import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { encryptJson, generateVaultKey, keyRing, toBase64 } from '~/crypto';
import { TEST_OTHER_USER_ID, TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault } from '~/test/items';
import { HUES } from '~/theme';

import { summarizeVault } from '../common';

const OTHER_VAULT_ID = '99887766-5544-4332-8110-ffeeddccbbaa';

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

describe('summarizeVault', () => {
  it('decrypts the name, colour, icon and roster', () => {
    const { vault } = makeTestVault({
      name: 'Streaming',
      colour: HUES.teal,
      icon: 'tv',
      permission: 'Edit',
      memberCount: 3,
    });

    const summary = summarizeVault(vault);

    expect(summary).toMatchObject({
      id: TEST_VAULT_ID,
      name: 'Streaming',
      hue: 'teal',
      icon: 'tv',
      type: 'Shared',
      permission: 'Edit',
      memberCount: 3,
      rotationPending: false,
    });
    expect(summary.problem).toBeUndefined();
    expect(summary.roster).toEqual([
      expect.objectContaining({ userId: keyRing.userId, permission: 'edit' }),
    ]);
  });

  it('falls back to the type icon and has no name for an unnamed vault', () => {
    const summary = summarizeVault(makeTestVault({ type: 'Personal' }).vault);

    expect(summary.name).toBeUndefined();
    expect(summary.icon).toBe('lock');
    expect(summary.problem).toBeUndefined();
  });

  it('blocks a vault whose metadata or roster does not decrypt', () => {
    const { vault } = makeTestVault({ name: 'Streaming' });

    expect(summarizeVault({ ...vault, encryptedMetadata: 'AAAA' }).problem).toBe('unreadable');
    expect(summarizeVault({ ...vault, rosterVersion: 2 }).problem).toBe('unreadable');
  });

  it('blocks a shared vault whose metadata claims to be personal', () => {
    const { vault } = makeTestVault({ name: 'Streaming', type: 'Personal' });

    const summary = summarizeVault({ ...vault, type: 'Shared' });

    expect(summary.problem).toBe('mismatch');
    expect(summary.name).toBeUndefined();
  });

  it('blocks a vault whose metadata names another owner', () => {
    const { vault } = makeTestVault({ name: 'Streaming' });

    expect(summarizeVault({ ...vault, ownerUserId: TEST_OTHER_USER_ID }).problem).toBe('mismatch');
  });

  it('blocks a lower roster version than one already seen this session, until the next unlock', async () => {
    const newer = makeTestVault({ name: 'Streaming', rosterVersion: 3 });
    expect(summarizeVault(newer.vault).problem).toBeUndefined();
    expect(summarizeVault(newer.vault).problem).toBeUndefined();

    const older = makeTestVault({ name: 'Streaming', rosterVersion: 2 });
    expect(summarizeVault(older.vault).problem).toBe('rollback');

    keyRing.lock();
    await unlockTestKeyRing();
    expect(
      summarizeVault(makeTestVault({ name: 'Streaming', rosterVersion: 2 }).vault).problem,
    ).toBeUndefined();
  });

  it('blocks a lower key version than one already seen this session', () => {
    expect(summarizeVault(makeTestVault({ keyVersion: 2 }).vault).problem).toBeUndefined();

    expect(summarizeVault(makeTestVault({ keyVersion: 1 }).vault).problem).toBe('rollback');
  });

  it('opens its own copy of a key the key ring does not hold yet (a vault created on another device)', async () => {
    const { vault } = makeTestVault({ id: OTHER_VAULT_ID, name: 'Created elsewhere' });
    keyRing.lock();
    await unlockTestKeyRing();
    expect(keyRing.hasVaultKey(OTHER_VAULT_ID, 1)).toBe(false);

    expect(summarizeVault(vault).name).toBe('Created elsewhere');
    expect(keyRing.hasVaultKey(OTHER_VAULT_ID, 1)).toBe(true);
  });

  it('blocks a vault without a usable key: a sealed copy waits for its grant to be verified', async () => {
    const { vault } = makeTestVault({ id: OTHER_VAULT_ID, name: 'Sealed' });
    keyRing.lock();
    await unlockTestKeyRing();

    const sealed = summarizeVault({
      ...vault,
      membership: { ...vault.membership, wrapType: 'SealedBox' },
    });
    const damagedCopy = summarizeVault({
      ...vault,
      membership: {
        ...vault.membership,
        encryptedVaultKey: toBase64(encryptJson(generateVaultKey(), {}, 'other')),
      },
    });

    expect(sealed.problem).toBe('checkingKey');
    expect(damagedCopy.problem).toBe('noKey');
    expect(keyRing.hasVaultKey(OTHER_VAULT_ID, 1)).toBe(false);
  });
});
