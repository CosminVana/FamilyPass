import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import { encryptContactsData } from '~/hooks/useContacts';
import { summarizeVault } from '~/hooks/useVaultSummaries';
import {
  api,
  type UpdateVaultRosterInput,
  type VaultMemberResponse,
  type VaultResponse,
} from '~/store';
import {
  makeTestAccount,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  TEST_VAULT_ID,
  unlockTestKeyRing,
} from '~/test/crypto';
import { fingerprintOf, publicKeysOf } from '~/test/grants';
import { makeTestVault } from '~/test/items';

import { deliverPendingKeys } from '../delivery';
import { countsDepartures, recordDepartures } from '../removal';

const bob = () => makeTestAccount('bob', TEST_OTHER_USER_ID);

const dispatch = ((action: unknown) =>
  typeof action === 'function' ? (action as (d: unknown) => unknown)(dispatch) : action) as <T>(
  action: T,
) => T extends (...args: never[]) => infer R ? R : T;

const stub = (endpoint: { initiate: unknown }, answer: (input: never) => unknown) =>
  vi
    .spyOn(endpoint as { initiate: (input: never) => unknown }, 'initiate')
    .mockImplementation((input) => ({
      unwrap: () => new Promise((resolve) => resolve(answer(input))),
    }));

const row = (
  userId: string,
  status: VaultMemberResponse['status'] = 'Active',
): VaultMemberResponse => ({
  userId,
  email: 'someone@example.com',
  displayName: null,
  permission: 'Edit',
  status,
  invitedByUserId: TEST_USER_ID,
  expiresAt: null,
});

let vault: VaultResponse;
let members: VaultMemberResponse[];
let saves: number;
let conflicts: number;
let keysSent: string[];

beforeEach(async () => {
  await unlockTestKeyRing();
  saves = 0;
  conflicts = 0;
  keysSent = [];
  members = [row(TEST_USER_ID)];
  vault = makeTestVault({
    roster: [
      { userId: TEST_USER_ID, permission: 'manage', fingerprint: fingerprintOf(makeTestAccount()) },
      { userId: TEST_OTHER_USER_ID, permission: 'edit', fingerprint: fingerprintOf(bob()) },
    ],
    memberCount: 1,
  }).vault;

  stub(api.endpoints.vaults, () => [vault]);
  stub(api.endpoints.vaultMembers, () => members);
  stub(api.endpoints.pendingVaultMembers, () =>
    members.filter((member) => member.status === 'PendingKey'),
  );
  stub(api.endpoints.updateVaultRoster, (input: UpdateVaultRosterInput) => {
    saves += 1;
    if (conflicts > 0) {
      conflicts -= 1;
      throw Object.assign(new Error('HTTP 409'), { status: 409 });
    }
    vault = {
      ...vault,
      encryptedRoster: input.encryptedRoster,
      rosterVersion: input.rosterVersion,
    };
  });
  stub(api.endpoints.userKeys, () => publicKeysOf(bob()));
  stub(api.endpoints.accountKeys, () => ({
    userId: TEST_USER_ID,
    accountKeyVersion: 1,
    encryptedContacts: encryptContactsData({ contacts: new Map(), vaults: new Map() }),
    rowVersion: 'v1',
  }));
  stub(api.endpoints.confirmVaultMember, (input: { userId: string }) => {
    keysSent.push(input.userId);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  keyRing.lock();
});

describe('recordDepartures', () => {
  it('keeps the key from someone who declined, although the server lists them as waiting later', async () => {
    expect(countsDepartures(vault)).toBe(true);

    expect(await dispatch(recordDepartures(TEST_VAULT_ID))).toBe('done');
    members = [row(TEST_USER_ID), row(TEST_OTHER_USER_ID, 'PendingKey')];
    vault = { ...vault, memberCount: 2 };
    await dispatch(deliverPendingKeys(vault));

    expect(keysSent).toEqual([]);
    expect(summarizeVault(vault)).toMatchObject({
      rotationPending: true,
      removed: [{ userId: TEST_OTHER_USER_ID, keyVersion: 1 }],
    });
    expect(countsDepartures(vault)).toBe(false);
  });

  it('records a person the user removed even when the server lists them again', async () => {
    members = [row(TEST_USER_ID), row(TEST_OTHER_USER_ID, 'PendingKey')];

    await dispatch(recordDepartures(TEST_VAULT_ID, [TEST_OTHER_USER_ID.toUpperCase()]));
    await dispatch(deliverPendingKeys(vault));

    expect(keysSent).toEqual([]);
  });

  it('starts over after a conflict and gives up in the end', async () => {
    conflicts = 9;
    expect(await dispatch(recordDepartures(TEST_VAULT_ID))).toBe('conflict');
    expect(saves).toBe(3);

    conflicts = 1;
    expect(await dispatch(recordDepartures(TEST_VAULT_ID))).toBe('done');
    expect(saves).toBe(5);
  });

  it('saves nothing when everyone is still there, or when only the user is missing', async () => {
    members = [row(TEST_USER_ID), row(TEST_OTHER_USER_ID)];
    expect(await dispatch(recordDepartures(TEST_VAULT_ID))).toBe('done');
    members = [row(TEST_OTHER_USER_ID)];
    expect(await dispatch(recordDepartures(TEST_VAULT_ID))).toBe('done');

    expect(saves).toBe(0);
  });

  it('is left to managers of vaults that can be shared', async () => {
    vault = { ...vault, membership: { ...vault.membership, permission: 'Edit' } };

    expect(countsDepartures(vault)).toBe(false);
    expect(await dispatch(recordDepartures(TEST_VAULT_ID))).toBe('forbidden');
    expect(countsDepartures({ ...vault, type: 'Personal' })).toBe(false);
    expect(saves).toBe(0);
  });
});
