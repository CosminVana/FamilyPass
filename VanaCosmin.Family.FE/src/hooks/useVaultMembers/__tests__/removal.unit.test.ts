import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { aadVaultRoster, decryptJson, fromBase64, keyRing, type VaultRoster } from '~/crypto';
import { ownFingerprint } from '~/hooks/useContacts';
import { hasUnfinishedRemoval } from '~/hooks/useVaultSummaries';
import { api, type RemoveVaultMemberInput } from '~/store';
import { TEST_OTHER_USER_ID, TEST_USER_ID, unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault } from '~/test/items';

import { removeFromVault } from '../removal';

const self = {
  userId: TEST_USER_ID,
  permission: 'manage' as const,
  fingerprint: '',
};
const other = { userId: TEST_OTHER_USER_ID, permission: 'edit' as const, fingerprint: 'fp-other' };

const dispatch = ((action: unknown) =>
  typeof action === 'function' ? (action as (d: unknown) => unknown)(dispatch) : action) as <T>(
  action: T,
) => T extends (...args: never[]) => infer R ? R : T;

let sent: RemoveVaultMemberInput[];
let statuses: number[];

beforeEach(async () => {
  await unlockTestKeyRing();
  self.fingerprint = ownFingerprint();
  sent = [];
  statuses = [];
  vi.spyOn(
    api.endpoints.removeVaultMember as unknown as { initiate: (input: never) => unknown },
    'initiate',
  ).mockImplementation((input: RemoveVaultMemberInput) => ({
    unwrap: () => {
      sent.push(input);
      const status = statuses.shift();
      return status
        ? Promise.reject(Object.assign(new Error(`HTTP ${status}`), { status }))
        : Promise.resolve();
    },
  }));
});
afterEach(() => {
  vi.restoreAllMocks();
  keyRing.lock();
});

const setup = () => {
  const roster = [self, other];
  const { vault, vaultKey } = makeTestVault({ keyVersion: 2, rosterVersion: 3, roster });
  const target = {
    id: vault.id,
    currentKeyVersion: 2,
    rosterVersion: 3,
    roster,
    removed: [],
    history: undefined,
  };
  const rosterOf = (input: RemoveVaultMemberInput) =>
    decryptJson<VaultRoster>(
      vaultKey,
      fromBase64(input.roster!.encryptedRoster),
      aadVaultRoster(vault.id, 2, 4),
    );
  return { target, rosterOf };
};

describe('removeFromVault', () => {
  it('moves the person to the removed list in the same request, with the key they still hold', async () => {
    const { target, rosterOf } = setup();

    const result = await dispatch(
      removeFromVault(target, { userId: TEST_OTHER_USER_ID, status: 'Active' }),
    );

    expect(result).toBe('done');
    expect(sent).toHaveLength(1);
    expect(sent[0].roster?.rosterVersion).toBe(4);
    expect(rosterOf(sent[0])).toMatchObject({
      members: [self],
      removed: [{ userId: TEST_OTHER_USER_ID, keyVersion: 2 }],
    });
  });

  it.each(['PendingKey', 'Invited'] as const)(
    'asks for a new key even when the server says the person is only %s',
    async (status) => {
      const { target, rosterOf } = setup();

      await dispatch(removeFromVault(target, { userId: TEST_OTHER_USER_ID, status }));

      const { members, removed = [] } = rosterOf(sent[0]);
      expect(removed).toEqual([{ userId: TEST_OTHER_USER_ID, keyVersion: 2 }]);
      expect(
        hasUnfinishedRemoval(
          { roster: members, removed, currentKeyVersion: 2, memberCount: 1 },
          new Date(),
        ),
      ).toBe(true);
    },
  );

  it('does not cancel an invitation without the member list that records it', async () => {
    const { target } = setup();
    statuses = [409];

    expect(
      await dispatch(removeFromVault(target, { userId: TEST_OTHER_USER_ID, status: 'Invited' })),
    ).toBe('conflict');
    expect(sent).toHaveLength(1);
  });

  it('still ends their access when the member list changed on another device', async () => {
    const { target } = setup();
    statuses = [409];

    const result = await dispatch(
      removeFromVault(target, { userId: TEST_OTHER_USER_ID, status: 'Active' }),
    );

    expect(result).toBe('done');
    expect(sent.map((input) => !!input.roster)).toEqual([true, false]);
  });

  it('reports a refusal without trying again', async () => {
    const { target } = setup();
    statuses = [400];

    expect(
      await dispatch(removeFromVault(target, { userId: TEST_OTHER_USER_ID, status: 'Active' })),
    ).toBe('invalid');
    expect(sent).toHaveLength(1);
  });
});
