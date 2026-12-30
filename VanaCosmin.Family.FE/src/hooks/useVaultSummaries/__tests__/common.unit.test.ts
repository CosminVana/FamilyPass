import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { encryptJson, generateVaultKey, keyRing, toBase64 } from '~/crypto';
import { ownFingerprint } from '~/hooks/useContacts';
import type { VaultResponse } from '~/store';
import {
  makeTestAccount,
  rosterSignerOf,
  TEST_OTHER_USER_ID,
  TEST_VAULT_ID,
  unlockTestKeyRing,
} from '~/test/crypto';
import { fingerprintOf } from '~/test/grants';
import { makeTestVault } from '~/test/items';
import { HUES } from '~/theme';

import { ensureVaultKey, OtherVaultKeyError, summarizeVault } from '../common';
import { acceptedRoster, rememberKnownVersions, type RosterMember } from '../integrity';

const OTHER_VAULT_ID = '99887766-5544-4332-8110-ffeeddccbbaa';

const CAROL_ID = 'cccccccc-0000-4000-8000-000000000003';

const self = (): RosterMember => ({
  userId: keyRing.userId,
  permission: 'manage',
  fingerprint: ownFingerprint(),
});

const vaultListing = (entry: RosterMember) => {
  const carol = makeTestAccount('carol', CAROL_ID);
  const manager = {
    userId: CAROL_ID,
    permission: 'manage' as const,
    fingerprint: fingerprintOf(carol),
  };
  return makeTestVault({ roster: [entry, manager], signer: rosterSignerOf(carol) });
};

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
    expect(summary.roster[0]).toMatchObject({ userId: keyRing.userId, permission: 'edit' });
  });

  it('reports an unfinished removal when someone on the roster left, although the server says nothing', () => {
    const self = {
      userId: keyRing.userId,
      permission: 'manage' as const,
      fingerprint: ownFingerprint(),
    };
    const left = { userId: TEST_OTHER_USER_ID, permission: 'edit' as const, fingerprint: 'f2' };

    const summary = summarizeVault(makeTestVault({ roster: [self, left], memberCount: 1 }).vault);
    const complete = summarizeVault(makeTestVault({ roster: [self, left], memberCount: 2 }).vault);

    expect(summary.rotationPending).toBe(true);
    expect(complete.rotationPending).toBe(false);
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

  it.each<[string, Partial<VaultResponse['membership']>, Partial<RosterMember>]>([
    ['more than a manager set', { permission: 'Manage' }, { permission: 'view' }],
    ['less than a manager set', { permission: 'View' }, { permission: 'manage' }],
    [
      'access that ended, although no manager set an end',
      { permission: 'Edit', expiresAt: '2020-01-01T00:00:00Z' },
      { permission: 'edit' },
    ],
    [
      'access that goes on, although it ended',
      { permission: 'Edit' },
      { permission: 'edit', expiresAt: '2020-01-01T00:00:00Z' },
    ],
  ])('blocks a vault when the server gives the user %s', (_, served, listed) => {
    const { vault } = vaultListing({ ...self(), ...listed });

    const summary = summarizeVault({ ...vault, membership: { ...vault.membership, ...served } });

    expect(summary.problem).toBe('accessDiffers');
  });

  it('blocks a vault whose member list does not name the user', () => {
    const { vault } = vaultListing({ ...self(), userId: TEST_OTHER_USER_ID });

    expect(summarizeVault(vault).problem).toBe('accessDiffers');
  });

  it('accepts an access end that the server and the member list agree on', () => {
    const expiresAt = '2099-01-01T00:00:00Z';
    const { vault } = vaultListing({ ...self(), permission: 'edit', expiresAt });
    const membership = { ...vault.membership, permission: 'Edit' as const, expiresAt };

    expect(summarizeVault({ ...vault, membership }).problem).toBeUndefined();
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

  it('blocks another key for a version the devices know, and opens again with the right one', () => {
    const { vault } = makeTestVault();
    const keyHash = keyRing.vaultKeyHash(TEST_VAULT_ID, 1);
    const other = makeTestVault().vault;
    const { problem, roster, history } = summarizeVault(other);
    expect(problem).toBeUndefined();
    const known = { keyVersion: 1, keyHash, ...acceptedRoster(1, roster, history!) };

    rememberKnownVersions(new Map([[TEST_VAULT_ID, known]]));

    expect(summarizeVault(other).problem).toBe('otherKey');
    expect(() => ensureVaultKey(other, 1)).toThrow(OtherVaultKeyError);
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(false);
    expect(summarizeVault(vault).problem).toBeUndefined();
  });

  it('drops the earlier key once the vault opens with a newer one, and does not take it back', () => {
    const { vault: before } = makeTestVault();
    const { problem, history } = summarizeVault(before);
    expect(problem).toBeUndefined();

    const { vault: after } = makeTestVault({ keyVersion: 2, rosterVersion: 2, history });
    expect(summarizeVault(after).problem).toBeUndefined();
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(false);
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 2)).toBe(true);

    expect(summarizeVault(before).problem).toBe('rollback');
    expect(() => ensureVaultKey(before, 1)).toThrow();
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(false);
  });

  it('keeps the earlier key when a vault claiming a newer version does not open', () => {
    const { vault } = makeTestVault();
    expect(summarizeVault(vault).problem).toBeUndefined();

    expect(summarizeVault({ ...vault, currentKeyVersion: 2 }).problem).toBe('noKey');

    expect(summarizeVault(vault).problem).toBeUndefined();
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
