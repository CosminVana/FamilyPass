import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing, type KnownVault } from '~/crypto';
import { encryptContactsData } from '~/hooks/useContacts';
import { api, type VaultResponse } from '~/store';
import { TEST_USER_ID, TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault } from '~/test/items';

import { rotateAccount } from '../rotateAccount';

const VIEWED_VAULT_ID = '99887766-5544-4332-8110-ffeeddccbbaa';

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

let managed: VaultResponse;
let viewed: VaultResponse;
let known: [string, KnownVault][];
let sent: unknown[];

const recordOf = (vaultId: string, overrides: Partial<KnownVault>): [string, KnownVault] => [
  vaultId,
  {
    keyVersion: 1,
    rosterVersion: 1,
    keyHash: keyRing.vaultKeyHash(vaultId, 1),
    managers: {},
    ...overrides,
  },
];

beforeEach(async () => {
  await unlockTestKeyRing();
  sent = [];
  known = [];
  managed = makeTestVault().vault;
  viewed = makeTestVault({ id: VIEWED_VAULT_ID, permission: 'View' }).vault;

  stub(api.endpoints.vaults, () => [managed, viewed]);
  stub(api.endpoints.vaultRotation, () => ({
    currentKeyVersion: managed.currentKeyVersion,
    rosterVersion: managed.rosterVersion,
    encryptedMetadata: managed.encryptedMetadata,
    encryptedRoster: managed.encryptedRoster,
    members: [{ userId: TEST_USER_ID, email: 'alice@example.com', status: 'Active' }],
    items: [],
    folders: [],
  }));
  stub(api.endpoints.accountKeys, () => ({
    userId: TEST_USER_ID,
    accountKeyVersion: 1,
    encryptedContacts: encryptContactsData({ contacts: new Map(), vaults: new Map(known) }),
    rowVersion: 'v1',
  }));
  stub(api.endpoints.rotateAccountKeys, (input) => sent.push(input));
});
afterEach(() => {
  vi.restoreAllMocks();
  keyRing.lock();
});

describe('rotating every key from the state the devices remember', () => {
  it.each([
    ['a managed vault with an older key', TEST_VAULT_ID, { keyVersion: 2 }, 'outdated'],
    ['a managed vault with an older member list', TEST_VAULT_ID, { rosterVersion: 2 }, 'outdated'],
    ['a managed vault with another key', TEST_VAULT_ID, { keyHash: 'ab'.repeat(32) }, 'otherKey'],
    ['another vault with an older key', VIEWED_VAULT_ID, { keyVersion: 2 }, 'outdated'],
    ['another vault with another key', VIEWED_VAULT_ID, { keyHash: 'ab'.repeat(32) }, 'otherKey'],
  ])('sends nothing when the server answers with %s', async (_, vaultId, record, reason) => {
    known = [recordOf(vaultId, record)];

    expect(await dispatch(rotateAccount('correct horse battery staple'))).toEqual({
      result: 'stopped',
      reason,
      name: '',
    });
    expect(sent).toEqual([]);
  });
});
