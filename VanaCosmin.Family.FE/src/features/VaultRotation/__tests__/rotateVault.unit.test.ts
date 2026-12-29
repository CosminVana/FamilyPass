import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { aadVaultRoster, decryptJson, fromBase64, keyRing, type VaultRoster } from '~/crypto';
import { encryptContactsData } from '~/hooks/useContacts';
import { api, type RotateVaultInput, type VaultMemberResponse } from '~/store';
import {
  makeTestAccount,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  TEST_VAULT_ID,
  type TestAccount,
  unlockTestKeyRing,
} from '~/test/crypto';
import { fingerprintOf, publicKeysOf } from '~/test/grants';
import { makeTestVault } from '~/test/items';

import { rotateVault } from '../rotateVault';

const CAROL_ID = 'cccccccc-0000-4000-8000-000000000003';
const alice = () => makeTestAccount();
const bob = () => makeTestAccount('bob', TEST_OTHER_USER_ID);
const carol = () => makeTestAccount('carol', CAROL_ID);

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

const entry = (account: TestAccount, permission: 'manage' | 'edit') => ({
  userId: account.userId,
  permission,
  fingerprint: fingerprintOf(account),
});

const row = (userId: string, displayName: string): VaultMemberResponse => ({
  userId,
  email: `${displayName.toLowerCase()}@example.com`,
  displayName,
  permission: 'Edit',
  status: 'Active',
  invitedByUserId: TEST_USER_ID,
  expiresAt: null,
});

let listed: VaultMemberResponse[];
let sent: RotateVaultInput[];
let conflicts: number;

beforeEach(async () => {
  await unlockTestKeyRing();
  sent = [];
  conflicts = 0;
  const { vault } = makeTestVault({
    roster: [entry(alice(), 'manage'), entry(bob(), 'edit'), entry(carol(), 'edit')],
  });
  const people = new Map([bob(), carol()].map((account) => [account.userId, account]));

  stub(api.endpoints.vaults, () => [vault]);
  stub(api.endpoints.vaultRotation, () => ({
    currentKeyVersion: 1,
    rosterVersion: 1,
    encryptedMetadata: vault.encryptedMetadata,
    encryptedRoster: vault.encryptedRoster,
    members: listed,
    items: [],
    folders: [],
  }));
  stub(api.endpoints.userKeys, (id: string) => publicKeysOf(people.get(id)!));
  stub(api.endpoints.accountKeys, () => ({
    userId: TEST_USER_ID,
    accountKeyVersion: 1,
    encryptedContacts: encryptContactsData({ contacts: new Map(), vaults: new Map() }),
    rowVersion: 'v1',
  }));
  stub(api.endpoints.rotateVault, (input: RotateVaultInput) => {
    sent.push(input);
    if (conflicts > 0) {
      conflicts -= 1;
      listed = [...listed, row(TEST_OTHER_USER_ID, 'Bob')];
      throw Object.assign(new Error('HTTP 409'), { status: 409 });
    }
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  keyRing.lock();
});

describe('rotating after a removal', () => {
  it('sends no new key and names the person when the server lists them again', async () => {
    listed = [row(TEST_USER_ID, 'Alice'), row(TEST_OTHER_USER_ID, 'Bob'), row(CAROL_ID, 'Carol')];

    const outcome = await dispatch(
      rotateVault(TEST_VAULT_ID, { removed: [TEST_OTHER_USER_ID.toUpperCase()] }),
    );

    expect(outcome).toEqual({ result: 'stopped', reason: 'stillListed', name: 'Bob' });
    expect(sent).toEqual([]);
  });

  it('keeps leaving them out when a conflict makes it start over', async () => {
    listed = [row(TEST_USER_ID, 'Alice'), row(CAROL_ID, 'Carol')];
    conflicts = 1;

    const outcome = await dispatch(rotateVault(TEST_VAULT_ID, { removed: [TEST_OTHER_USER_ID] }));

    expect(outcome).toEqual({ result: 'stopped', reason: 'stillListed', name: 'Bob' });
    expect(sent).toHaveLength(1);
    expect(sent[0].members.map((member) => member.userId)).toEqual([TEST_USER_ID, CAROL_ID]);
  });

  it('gives the new key to the others and records the removal in the member list', async () => {
    listed = [row(TEST_USER_ID, 'Alice'), row(CAROL_ID, 'Carol')];
    let vaultKey: Uint8Array | undefined;
    const addVaultKey = keyRing.addVaultKey.bind(keyRing);
    vi.spyOn(keyRing, 'addVaultKey').mockImplementation((id, version, key) => {
      vaultKey = key.slice();
      addVaultKey(id, version, key);
    });

    const outcome = await dispatch(rotateVault(TEST_VAULT_ID, { removed: [TEST_OTHER_USER_ID] }));

    expect(outcome.result).toBe('done');
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(false);
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 2)).toBe(true);
    expect(sent[0].members.map((member) => member.userId)).toEqual([TEST_USER_ID, CAROL_ID]);
    const roster = decryptJson<VaultRoster>(
      vaultKey!,
      fromBase64(sent[0].encryptedRoster),
      aadVaultRoster(TEST_VAULT_ID, 2, 2),
    );
    expect(roster.members.map((member) => member.userId)).toEqual([TEST_USER_ID, CAROL_ID]);
    expect(roster.removed).toEqual([{ userId: TEST_OTHER_USER_ID, keyVersion: 1 }]);
  });
});
