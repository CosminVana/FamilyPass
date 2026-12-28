import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { aadVaultRoster, decryptJson, fromBase64, keyRing, type VaultRoster } from '~/crypto';
import { TEST_OTHER_USER_ID, TEST_USER_ID, unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault } from '~/test/items';

import { buildInvite } from '../invite';
import { encryptNextRoster, toRosterPermission, withMember, withoutMember } from '../roster';

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const self = { userId: TEST_USER_ID, permission: 'manage' as const, fingerprint: 'fp-self' };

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

  it('encrypts the next version under the current key with the roster AAD', () => {
    const { vault, vaultKey } = makeTestVault({ keyVersion: 3, rosterVersion: 4 });
    const target = { id: vault.id, currentKeyVersion: 3, rosterVersion: 4 };

    const next = encryptNextRoster(target, [self]);

    expect(next.rosterVersion).toBe(5);
    const blob = fromBase64(next.encryptedRoster);
    expect(decryptJson<VaultRoster>(vaultKey, blob, aadVaultRoster(vault.id, 3, 5))).toEqual({
      members: [self],
    });
    expect(() => decryptJson(vaultKey, blob, aadVaultRoster(vault.id, 3, 4))).toThrow();
  });

  it('builds an invitation that lists the person with the fingerprint this device saw', () => {
    const { vault, vaultKey } = makeTestVault();
    const target = {
      id: vault.id,
      type: 'Shared' as const,
      currentKeyVersion: 1,
      rosterVersion: 1,
      roster: [self],
    };

    const { request, roster } = buildInvite(
      target,
      { userId: TEST_OTHER_USER_ID, fingerprint: 'fp-ana' },
      'Edit',
      '2027-01-01T00:00:00.000Z',
    );

    const entry = { userId: TEST_OTHER_USER_ID, permission: 'edit', fingerprint: 'fp-ana' };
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
    ).toEqual({ members: [self, entry] });
  });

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
        },
        { userId: TEST_OTHER_USER_ID, fingerprint: 'fp-ana' },
        'View',
        null,
      ),
    ).toThrow();
  });
});
