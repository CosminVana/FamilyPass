import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  aadVaultRoster,
  decryptJson,
  fromBase64,
  keyRing,
  type KnownVault,
  type PinnedContact,
  type VaultRoster,
} from '~/crypto';
import { decryptContactsData, encryptContactsData } from '~/hooks/useContacts';
import { summarizeVault } from '~/hooks/useVaultSummaries';
import {
  api,
  type RotateVaultInput,
  type VaultMemberResponse,
  type VaultResponse,
  type VaultRotationSnapshotResponse,
} from '~/store';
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
const DAMAGED_ITEM_ID = 'dddddddd-0000-4000-8000-000000000004';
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
let served: VaultResponse;
let stores: boolean;
let failingReads: number;
let contactsBlob: string;
let storedItems: VaultRotationSnapshotResponse['items'];

const pin = (account: TestAccount): [string, PinnedContact] => [
  account.userId,
  { fingerprint: fingerprintOf(account), trust: 'tofu', pinnedAt: '2026-12-01T10:00:00Z' },
];

const serveContacts = (
  vaults: [string, KnownVault][] = [],
  pins: [string, PinnedContact][] = [pin(bob()), pin(carol())],
) => {
  contactsBlob = encryptContactsData({ contacts: new Map(pins), vaults: new Map(vaults) });
};

const afterRotation = (input: RotateVaultInput): VaultResponse => ({
  ...served,
  currentKeyVersion: input.newKeyVersion,
  rosterVersion: input.rosterVersion,
  encryptedMetadata: input.encryptedMetadata,
  encryptedRoster: input.encryptedRoster,
  memberCount: input.members.length,
  membership: {
    ...served.membership,
    keyVersion: input.newKeyVersion,
    encryptedVaultKey: input.members.find((member) => member.userId === TEST_USER_ID)!
      .encryptedVaultKey,
  },
});

beforeEach(async () => {
  await unlockTestKeyRing();
  sent = [];
  conflicts = 0;
  stores = true;
  failingReads = 0;
  storedItems = [];
  serveContacts();
  const { vault } = makeTestVault({
    roster: [entry(alice(), 'manage'), entry(bob(), 'edit'), entry(carol(), 'edit')],
  });
  served = vault;
  const people = new Map([bob(), carol()].map((account) => [account.userId, account]));

  stub(api.endpoints.vaults, () => {
    if (sent.length > 0 && failingReads > 0) {
      failingReads -= 1;
      throw Object.assign(new Error('HTTP 503'), { status: 503 });
    }
    return [served];
  });
  stub(api.endpoints.vaultRotation, () => ({
    currentKeyVersion: served.currentKeyVersion,
    rosterVersion: served.rosterVersion,
    encryptedMetadata: served.encryptedMetadata,
    encryptedRoster: served.encryptedRoster,
    members: listed,
    items: storedItems,
    folders: [],
  }));
  stub(api.endpoints.userKeys, (id: string) => publicKeysOf(people.get(id)!));
  stub(api.endpoints.accountKeys, () => ({
    userId: TEST_USER_ID,
    accountKeyVersion: 1,
    encryptedContacts: contactsBlob,
    rowVersion: 'v1',
  }));
  stub(api.endpoints.updateContacts, (input: { encryptedContacts: string }) => {
    contactsBlob = input.encryptedContacts;
    return { rowVersion: 'v2' };
  });
  stub(api.endpoints.rotateVault, (input: RotateVaultInput) => {
    sent.push(input);
    if (conflicts > 0) {
      conflicts -= 1;
      listed = [...listed, row(TEST_OTHER_USER_ID, 'Bob')];
      throw Object.assign(new Error('HTTP 409'), { status: 409 });
    }
    if (stores) served = afterRotation(input);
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

describe('a vault with something that does not open', () => {
  it('sends nothing, keeps the key and names what is damaged', async () => {
    listed = [row(TEST_USER_ID, 'Alice'), row(CAROL_ID, 'Carol')];
    const garbage = btoa('x'.repeat(80));
    storedItems = [
      {
        id: DAMAGED_ITEM_ID,
        revision: 1,
        encryptedItemKey: garbage,
        itemKeyVaultKeyVersion: 1,
        encryptedPayload: garbage,
        deletedAt: null,
        revisions: [],
      },
    ];

    const outcome = await dispatch(rotateVault(TEST_VAULT_ID, { removed: [TEST_OTHER_USER_ID] }));

    expect(outcome).toMatchObject({
      result: 'stopped',
      reason: 'damaged',
      damage: { vaultId: TEST_VAULT_ID, items: [{ id: DAMAGED_ITEM_ID }] },
    });
    expect(sent).toEqual([]);
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 1)).toBe(true);
    expect(keyRing.hasVaultKey(TEST_VAULT_ID, 2)).toBe(false);
  });
});

describe('checking that the new key was saved', () => {
  beforeEach(() => {
    listed = [row(TEST_USER_ID, 'Alice'), row(CAROL_ID, 'Carol')];
  });
  const rotate = () => dispatch(rotateVault(TEST_VAULT_ID, { removed: [TEST_OTHER_USER_ID] }));

  it('is not done when the server confirms the rotation but drops it, and blocks the vault', async () => {
    stores = false;

    expect(await rotate()).toEqual({ result: 'unconfirmed' });

    expect(summarizeVault(served).problem).toBe('rollback');
    expect(decryptContactsData(contactsBlob).vaults.get(TEST_VAULT_ID)).toMatchObject({
      keyVersion: 2,
      rosterVersion: 2,
    });
  });

  it('is not done when the server returns another key for the user than the one sent', async () => {
    const own = served.membership.encryptedVaultKey;
    stub(api.endpoints.vaults, () => [
      { ...served, membership: { ...served.membership, encryptedVaultKey: own } },
    ]);

    expect((await rotate()).result).toBe('unconfirmed');
  });

  it('remembers the new versions, key and managers once it is saved', async () => {
    expect((await rotate()).result).toBe('done');

    const { history } = summarizeVault(served);
    expect(history).toBeDefined();
    expect(decryptContactsData(contactsBlob).vaults.get(TEST_VAULT_ID)).toEqual({
      keyVersion: 2,
      rosterVersion: 2,
      keyHash: keyRing.vaultKeyHash(TEST_VAULT_ID, 2),
      managers: { [TEST_USER_ID]: fingerprintOf(alice()) },
      rosterHash: history!.previous,
    });
  });

  it('reads again after a failed read, and gives up after three', async () => {
    failingReads = 2;
    expect((await rotate()).result).toBe('done');

    sent = [];
    failingReads = 3;
    expect((await dispatch(rotateVault(TEST_VAULT_ID))).result).toBe('unconfirmed');
  });
});

describe('starting from the state the devices remember', () => {
  const known = (overrides: Partial<KnownVault> = {}): KnownVault => ({
    keyVersion: 1,
    rosterVersion: 1,
    keyHash: keyRing.vaultKeyHash(TEST_VAULT_ID, 1),
    managers: {},
    rosterHash: 'cd'.repeat(32),
    ...overrides,
  });
  beforeEach(() => {
    listed = [row(TEST_USER_ID, 'Alice'), row(CAROL_ID, 'Carol')];
  });

  it.each([
    ['an older key', { keyVersion: 2, rosterVersion: 2 }, 'outdated'],
    ['an older member list', { rosterVersion: 2 }, 'outdated'],
    ['another key for the same version', { keyHash: 'ab'.repeat(32) }, 'otherKey'],
  ])('sends nothing when the server answers with %s', async (_, record, reason) => {
    serveContacts([[TEST_VAULT_ID, known(record)]]);

    expect(await dispatch(rotateVault(TEST_VAULT_ID))).toEqual({
      result: 'stopped',
      reason,
      name: '',
    });
    expect(sent).toEqual([]);
  });

  it('sends nothing when the remembered state cannot be read', async () => {
    contactsBlob = 'AAAA';
    listed = [row(TEST_USER_ID, 'Alice')];

    expect(await dispatch(rotateVault(TEST_VAULT_ID))).toMatchObject({
      reason: 'contactsUnavailable',
    });
    expect(sent).toEqual([]);
  });

  it('refuses the state from before an earlier removal', async () => {
    const before = served;
    await dispatch(rotateVault(TEST_VAULT_ID, { removed: [TEST_OTHER_USER_ID] }));
    served = before;
    listed = [...listed, row(TEST_OTHER_USER_ID, 'Bob')];
    sent = [];

    expect(await dispatch(rotateVault(TEST_VAULT_ID))).toMatchObject({ reason: 'outdated' });
    expect(sent).toEqual([]);
  });
});
