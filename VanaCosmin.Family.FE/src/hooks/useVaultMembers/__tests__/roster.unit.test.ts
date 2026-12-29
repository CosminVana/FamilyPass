import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { aadVaultRoster, decryptJson, fromBase64, keyRing, type VaultRoster } from '~/crypto';
import { ownFingerprint } from '~/hooks/useContacts';
import { TEST_OTHER_USER_ID, TEST_USER_ID, unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault } from '~/test/items';

import { buildInvite } from '../invite';
import {
  encryptNextRoster,
  MAX_REMOVED_MEMBERS,
  toRosterPermission,
  withMember,
  withoutMember,
  withRemoved,
} from '../roster';

beforeEach(async () => {
  await unlockTestKeyRing();
  self.fingerprint = ownFingerprint();
});
afterEach(() => keyRing.lock());

const THIRD_USER_ID = '12345678-90ab-4cde-8f01-234567890abc';
const self = { userId: TEST_USER_ID, permission: 'manage' as const, fingerprint: '' };

describe('roster changes', () => {
  it('adds a member, replaces the same user and removes one', () => {
    const added = withMember([self], {
      userId: TEST_OTHER_USER_ID.toUpperCase(),
      permission: 'view',
      fingerprint: 'fp-1',
    });
    expect(added).toEqual([
      self,
      { userId: TEST_OTHER_USER_ID, permission: 'view', fingerprint: 'fp-1' },
    ]);

    const replaced = withMember(added, {
      userId: TEST_OTHER_USER_ID,
      permission: 'edit',
      fingerprint: 'fp-2',
    });
    expect(replaced).toHaveLength(2);
    expect(replaced[1]).toMatchObject({ permission: 'edit', fingerprint: 'fp-2' });

    expect(withoutMember(replaced, TEST_OTHER_USER_ID.toUpperCase())).toEqual([self]);
    expect(toRosterPermission('Manage')).toBe('manage');
  });

  it('records a removal once per person and keeps only the latest ones', () => {
    const once = withRemoved([], TEST_OTHER_USER_ID, 1);
    expect(withRemoved(once, TEST_OTHER_USER_ID.toUpperCase(), 2)).toEqual([
      { userId: TEST_OTHER_USER_ID, keyVersion: 2 },
    ]);

    const full = Array.from({ length: MAX_REMOVED_MEMBERS }, (_, index) => ({
      userId: `12345678-90ab-4cde-8f01-${String(index).padStart(12, '0')}`,
      keyVersion: 1,
    }));
    const next = withRemoved(full, TEST_OTHER_USER_ID, 2);
    expect(next).toHaveLength(MAX_REMOVED_MEMBERS);
    expect(next.at(-1)).toEqual({ userId: TEST_OTHER_USER_ID, keyVersion: 2 });
  });

  it('encrypts the next version under the current key with the roster AAD', () => {
    const { vault, vaultKey } = makeTestVault({ keyVersion: 3, rosterVersion: 4 });
    const target = {
      id: vault.id,
      currentKeyVersion: 3,
      rosterVersion: 4,
      roster: [self],
      history: undefined,
    };

    const { input: next } = encryptNextRoster(target, [self], []);

    expect(next.rosterVersion).toBe(5);
    const blob = fromBase64(next.encryptedRoster);
    expect(decryptJson<VaultRoster>(vaultKey, blob, aadVaultRoster(vault.id, 3, 5))).toMatchObject({
      members: [self],
      proof: { by: TEST_USER_ID },
    });
    expect(() => decryptJson(vaultKey, blob, aadVaultRoster(vault.id, 3, 4))).toThrow();
  });

  it('builds an invitation that lists the person with the fingerprint this device saw and clears their removal', () => {
    const { vault, vaultKey } = makeTestVault();
    const target = {
      id: vault.id,
      type: 'Shared' as const,
      currentKeyVersion: 1,
      rosterVersion: 1,
      roster: [self],
      removed: [
        { userId: TEST_OTHER_USER_ID, keyVersion: 1 },
        { userId: THIRD_USER_ID, keyVersion: 1 },
      ],
      history: undefined,
    };

    const { request, roster } = buildInvite(
      target,
      { userId: TEST_OTHER_USER_ID, fingerprint: 'fp-ana', state: 'verifiedMatch' },
      'Edit',
      '2027-01-01T00:00:00.000Z',
    );

    const entry = {
      userId: TEST_OTHER_USER_ID,
      permission: 'edit',
      fingerprint: 'fp-ana',
      expiresAt: '2027-01-01T00:00:00.000Z',
    };
    expect(roster).toEqual([self, entry]);
    expect(request).toMatchObject({
      vaultId: vault.id,
      userId: TEST_OTHER_USER_ID,
      permission: 'Edit',
      expiresAt: '2027-01-01T00:00:00.000Z',
      rosterVersion: 2,
    });
    expect(
      decryptJson<VaultRoster>(
        vaultKey,
        fromBase64(request.encryptedRoster),
        aadVaultRoster(vault.id, 1, 2),
      ),
    ).toMatchObject({
      members: [self, entry],
      removed: [{ userId: THIRD_USER_ID, keyVersion: 1 }],
    });
  });

  it('signs nothing for a user the member list does not name as a manager with these keys', () => {
    const { vault } = makeTestVault();
    const target = { id: vault.id, currentKeyVersion: 1, rosterVersion: 1, history: undefined };

    for (const roster of [[], [{ ...self, fingerprint: 'old' }]])
      expect(() => encryptNextRoster({ ...target, roster }, [self], [])).toThrow();
    const editor = { ...self, permission: 'edit' as const };
    expect(() => encryptNextRoster({ ...target, roster: [editor] }, [self], [])).toThrow();
  });

  it.each(['new', 'match', 'changed', 'rejected'] as const)(
    'builds no invitation, for any permission, while the comparison is %s',
    (state) => {
      const { vault } = makeTestVault();
      const target = {
        id: vault.id,
        type: 'Shared' as const,
        currentKeyVersion: 1,
        rosterVersion: 1,
        roster: [self],
        removed: [],
        history: undefined,
      };
      const person = { userId: TEST_OTHER_USER_ID, fingerprint: 'fp-ana', state };

      for (const permission of ['View', 'Edit', 'Manage'] as const)
        expect(() => buildInvite(target, person, permission, null)).toThrow();
    },
  );

  it('never invites anyone to a personal vault', () => {
    const { vault } = makeTestVault();
    expect(() =>
      buildInvite(
        {
          id: vault.id,
          type: 'Personal',
          currentKeyVersion: 1,
          rosterVersion: 1,
          roster: [self],
          removed: [],
          history: undefined,
        },
        { userId: TEST_OTHER_USER_ID, fingerprint: 'fp-ana', state: 'verifiedMatch' },
        'View',
        null,
      ),
    ).toThrow();
  });
});
