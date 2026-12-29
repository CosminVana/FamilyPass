import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import { encryptContactsData } from '~/hooks/useContacts';
import { api, type VaultMemberResponse } from '~/store';
import {
  makeTestAccount,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  TEST_VAULT_ID,
  unlockTestKeyRing,
} from '~/test/crypto';
import { publicKeysOf } from '~/test/grants';

import { personLabel, previewRemoval } from '../preview';

const CAROL_ID = 'cccccccc-0000-4000-8000-000000000003';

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
  displayName: string,
  status: VaultMemberResponse['status'] = 'Active',
): VaultMemberResponse => ({
  userId,
  email: `${displayName.toLowerCase()}@example.com`,
  displayName,
  permission: 'Edit',
  status,
  invitedByUserId: TEST_USER_ID,
  expiresAt: null,
});

const entry = (userId: string) => ({ userId, permission: 'edit' as const, fingerprint: 'fp' });

const vault = {
  id: TEST_VAULT_ID,
  currentKeyVersion: 1,
  rosterVersion: 1,
  roster: [entry(TEST_USER_ID), entry(TEST_OTHER_USER_ID), entry(CAROL_ID)],
  removed: [],
  history: undefined,
};

let members: VaultMemberResponse[];
let bobExists: boolean;

beforeEach(async () => {
  await unlockTestKeyRing();
  bobExists = true;
  stub(api.endpoints.vaultMembers, () => members);
  stub(api.endpoints.userKeys, () => {
    if (!bobExists) throw Object.assign(new Error('HTTP 404'), { status: 404 });
    return publicKeysOf(makeTestAccount('bob', TEST_OTHER_USER_ID));
  });
  stub(api.endpoints.accountKeys, () => ({
    userId: TEST_USER_ID,
    accountKeyVersion: 1,
    encryptedContacts: encryptContactsData({ contacts: new Map(), vaults: new Map() }),
    rowVersion: 'v1',
  }));
});
afterEach(() => {
  vi.restoreAllMocks();
  keyRing.lock();
});

describe('previewRemoval', () => {
  it('names who gets the new key, who is still joining and who loses access', async () => {
    members = [row(TEST_USER_ID, 'Alice'), row(CAROL_ID, 'Carol', 'Invited')];

    expect(await dispatch(previewRemoval(vault))).toEqual({
      result: 'ready',
      preview: {
        receiving: [{ userId: TEST_USER_ID, name: 'Alice (alice@example.com)', isSelf: true }],
        waiting: [{ userId: CAROL_ID, name: 'Carol (carol@example.com)', isSelf: false }],
        losing: [{ userId: TEST_OTHER_USER_ID, name: 'Bob (bob@example.com)', isSelf: false }],
      },
    });
  });

  it('still lists someone whose account is gone, without a name', async () => {
    members = [row(TEST_USER_ID, 'Alice'), row(CAROL_ID, 'Carol')];
    bobExists = false;

    expect(await dispatch(previewRemoval(vault))).toMatchObject({
      preview: { losing: [{ userId: TEST_OTHER_USER_ID, name: null }] },
    });
  });

  it('asks nothing when the server lists someone the vault does not know', async () => {
    members = [row(TEST_USER_ID, 'Alice'), row('dddddddd-0000-4000-8000-000000000004', 'Mallory')];

    expect(await dispatch(previewRemoval(vault))).toEqual({
      result: 'stopped',
      reason: 'notInRoster',
      name: 'Mallory',
    });
  });
});

describe('personLabel', () => {
  it('shows the email next to the name, and only once', () => {
    expect(personLabel('Bob', 'bob@example.com')).toBe('Bob (bob@example.com)');
    expect(personLabel('bob@example.com', 'bob@example.com')).toBe('bob@example.com');
    expect(personLabel(' ', 'bob@example.com')).toBe('bob@example.com');
    expect(personLabel('Bob', null)).toBe('Bob');
    expect(personLabel(null, null)).toBeNull();
  });
});
