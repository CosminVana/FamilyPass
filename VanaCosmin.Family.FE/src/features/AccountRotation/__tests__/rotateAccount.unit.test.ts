import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing, type KnownVault } from '~/crypto';
import { encryptContactsData } from '~/hooks/useContacts';
import { api, type VaultResponse } from '~/store';
import {
  makeTestAccount,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  TEST_VAULT_ID,
  unlockTestKeyRing,
} from '~/test/crypto';
import { fingerprintOf, publicKeysOf } from '~/test/grants';
import { makeTestVault } from '~/test/items';

import { rotateAccount, rotateAccountWithQuestions } from '../rotateAccount';

class InstantKeyDerivation {
  onmessage?: (event: { data: { key: Uint8Array } }) => void;
  terminate() {}
  postMessage() {
    this.onmessage?.({ data: { key: new Uint8Array(32).fill(7) } });
  }
}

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
    rosterHash: 'cd'.repeat(32),
    ...overrides,
  },
];

beforeEach(async () => {
  await unlockTestKeyRing();
  vi.stubGlobal('self', { location: new URL('https://app.example') });
  vi.stubGlobal('Worker', InstantKeyDerivation);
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
  vi.unstubAllGlobals();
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

describe('a vault for which the server states another access than the member list', () => {
  it.each<[string, Partial<VaultResponse['membership']>]>([
    ['a manager is told View', { permission: 'View' }],
    ['a manager is told that their access ended', { expiresAt: '2020-01-01T00:00:00Z' }],
  ])('stops and sends nothing when %s', async (_, served) => {
    managed = { ...managed, membership: { ...managed.membership, ...served } };

    expect(await dispatch(rotateAccount('correct horse battery staple'))).toEqual({
      result: 'accessDiffers',
    });
    expect(sent).toEqual([]);
  });
});

describe('an answer that the new keys were not saved', () => {
  it.each([
    [429, 1, { result: 'tooMany' }],
    [409, 3, { result: 'conflict' }],
    [500, 1, { result: 'failed' }],
  ])('%i is tried %i time(s) and reported', async (status, tries, outcome) => {
    stub(api.endpoints.rotateAccountKeys, (input) => {
      sent.push(input);
      return Promise.reject(Object.assign(new Error('refused'), { status }));
    });

    expect(await dispatch(rotateAccount('correct horse battery staple'))).toEqual(outcome);
    expect(sent).toHaveLength(tries);
    expect(keyRing.isUnlocked()).toBe(true);
  });

  it('is a wait when the server already refuses to be read from', async () => {
    stub(api.endpoints.vaultRotation, () =>
      Promise.reject(Object.assign(new Error('refused'), { status: 429 })),
    );

    expect(await dispatch(rotateAccount('correct horse battery staple'))).toEqual({
      result: 'tooMany',
    });
    expect(sent).toEqual([]);
  });
});

describe('someone whose keys were never seen, before every key changes', () => {
  it('is asked about, and nothing is sent when the user cancels', async () => {
    const bob = makeTestAccount('bob', TEST_OTHER_USER_ID);
    managed = makeTestVault({
      roster: [
        {
          userId: TEST_USER_ID,
          permission: 'manage',
          fingerprint: fingerprintOf(makeTestAccount()),
        },
        { userId: TEST_OTHER_USER_ID, permission: 'view', fingerprint: fingerprintOf(bob) },
      ],
    }).vault;
    stub(api.endpoints.vaultRotation, () => ({
      ...managed,
      members: [TEST_USER_ID, TEST_OTHER_USER_ID].map((userId) => ({
        userId,
        email: 'bob@example.com',
        status: 'Active',
      })),
      items: [],
      folders: [],
    }));
    stub(api.endpoints.userKeys, () => publicKeysOf(bob));
    const ask = vi.fn().mockResolvedValue('cancel');

    expect(
      await dispatch(rotateAccountWithQuestions('correct horse battery staple', ask)),
    ).toMatchObject({ result: 'stopped', reason: 'unpinned' });

    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0][0]).toMatchObject({
      reason: 'unpinned',
      vaultId: TEST_VAULT_ID,
      userId: TEST_OTHER_USER_ID,
    });
    expect(sent).toEqual([]);
  });
});
