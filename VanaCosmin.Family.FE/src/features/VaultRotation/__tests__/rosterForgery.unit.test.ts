import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  aadVaultRoster,
  keyRing,
  type PinnedContact,
  signRoster,
  toBase64,
  type VaultRoster,
} from '~/crypto';
import { decryptContactsData, encryptContactsData } from '~/hooks/useContacts';
import { deliverPendingKeys } from '~/hooks/useVaultMembers';
import { summarizeVault } from '~/hooks/useVaultSummaries';
import {
  api,
  type RotateVaultInput,
  type UpdateVaultRosterInput,
  type VaultMemberResponse,
  type VaultResponse,
} from '~/store';
import {
  makeTestAccount,
  rosterSignerOf,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  TEST_VAULT_ID,
  type TestAccount,
  unlockTestKeyRing,
} from '~/test/crypto';
import { fingerprintOf, publicKeysOf } from '~/test/grants';
import { makeTestVault } from '~/test/items';

import type { RotationQuestion } from '../rotation';
import { rotateWithQuestions, type RotationAnswer } from '../rotationQuestion';

const MALLORY_ID = 'dddddddd-0000-4000-8000-000000000004';
const alice = () => makeTestAccount();
const bob = () => makeTestAccount('bob', TEST_OTHER_USER_ID);
const mallory = () => makeTestAccount('mallory', MALLORY_ID);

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

type Members = VaultRoster['members'];
const entry = (account: TestAccount, permission: Members[number]['permission']) => ({
  userId: account.userId,
  permission,
  fingerprint: fingerprintOf(account),
});
const row = (
  account: TestAccount,
  status: VaultMemberResponse['status'] = 'Active',
): VaultMemberResponse => ({
  userId: account.userId,
  email: 'bob@example.com',
  displayName: account.userId === MALLORY_ID ? 'Mallory' : 'Bob',
  permission: 'Edit',
  status,
  invitedByUserId: TEST_USER_ID,
  expiresAt: null,
});

let served: VaultResponse;
let listed: VaultMemberResponse[];
let rotations: RotateVaultInput[];
let rosters: UpdateVaultRosterInput[];
let removals: string[];
let keysSent: string[];
let contactsBlob: string;

const serveContacts = (pins: [string, PinnedContact][] = []) => {
  contactsBlob = encryptContactsData({ contacts: new Map(pins), vaults: new Map() });
};

const forgeAs = (viewer: TestAccount): VaultResponse => {
  const { history } = summarizeVault(served);
  const { document } = signRoster(
    { vaultId: TEST_VAULT_ID, keyVersion: 1, rosterVersion: 2 },
    [entry(alice(), 'manage'), entry(viewer, 'manage'), entry(mallory(), 'edit')],
    [],
    rosterSignerOf(viewer),
    history,
  );
  const aad = aadVaultRoster(TEST_VAULT_ID, 1, 2);
  return {
    ...served,
    rosterVersion: 2,
    memberCount: 3,
    encryptedRoster: toBase64(keyRing.encryptJsonWithVaultKey(TEST_VAULT_ID, 1, document, aad)),
  };
};

beforeEach(async () => {
  await unlockTestKeyRing();
  rotations = [];
  rosters = [];
  removals = [];
  keysSent = [];
  listed = [row(alice()), row(bob())];
  serveContacts();
  served = makeTestVault({ roster: [entry(alice(), 'manage'), entry(bob(), 'view')] }).vault;
  const people = new Map([bob(), mallory()].map((account) => [account.userId, account]));

  stub(api.endpoints.vaults, () => [served]);
  stub(api.endpoints.vaultRotation, () => ({
    currentKeyVersion: served.currentKeyVersion,
    rosterVersion: served.rosterVersion,
    encryptedMetadata: served.encryptedMetadata,
    encryptedRoster: served.encryptedRoster,
    members: listed,
    items: [],
    folders: [],
  }));
  stub(api.endpoints.pendingVaultMembers, () =>
    listed.filter((member) => member.status === 'PendingKey'),
  );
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
  stub(api.endpoints.confirmVaultMember, (input: { userId: string }) => {
    keysSent.push(input.userId);
  });
  stub(api.endpoints.updateVaultRoster, (input: UpdateVaultRosterInput) => {
    rosters.push(input);
    served = { ...served, ...input };
  });
  stub(
    api.endpoints.removeVaultMember,
    ({ userId, roster }: { userId: string; roster: UpdateVaultRosterInput }) => {
      removals.push(userId);
      listed = listed.filter((member) => member.userId !== userId);
      served = { ...served, ...roster };
    },
  );
  stub(api.endpoints.rotateVault, (input: RotateVaultInput) => {
    rotations.push(input);
    served = {
      ...served,
      currentKeyVersion: input.newKeyVersion,
      rosterVersion: input.rosterVersion,
      encryptedMetadata: input.encryptedMetadata,
      encryptedRoster: input.encryptedRoster,
      memberCount: input.members.length,
      membership: {
        ...served.membership,
        keyVersion: input.newKeyVersion,
        encryptedVaultKey: input.members.find((m) => m.userId === TEST_USER_ID)!.encryptedVaultKey,
      },
    };
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  keyRing.lock();
});

const rotate = (answers: RotationAnswer[], limits = {}) => {
  const asked: RotationQuestion[] = [];
  const outcome = dispatch(
    rotateWithQuestions(
      TEST_VAULT_ID,
      (question) => {
        asked.push(question);
        return Promise.resolve(answers.shift() ?? 'cancel');
      },
      limits,
    ),
  );
  return outcome.then((result) => ({ result, asked }));
};

describe('a roster written by a View member', () => {
  it('is refused, and nobody on it gets a key', async () => {
    served = forgeAs(bob());
    listed = [row(alice()), row(bob()), row(mallory(), 'PendingKey')];

    expect(summarizeVault(served).problem).toBe('rosterRefused');
    expect(await dispatch(deliverPendingKeys(served))).toEqual([]);
    const { result } = await rotate(['keep', 'keep']);

    expect(result).toMatchObject({ result: 'stopped', reason: 'rosterRefused' });
    expect(keysSent).toEqual([]);
    expect(rotations).toEqual([]);
  });
});

describe('people whose keys were never seen, before a key change', () => {
  it('sends nothing when the user cancels', async () => {
    const { result, asked } = await rotate(['cancel']);

    expect(asked).toMatchObject([{ reason: 'unpinned', userId: TEST_OTHER_USER_ID }]);
    expect(result).toMatchObject({ result: 'stopped', reason: 'unpinned' });
    expect(rotations).toEqual([]);
  });

  it('keeps someone unreachable without a comparison, and asks only once', async () => {
    const { result, asked } = await rotate(['keep']);

    expect(result.result).toBe('done');
    expect(asked).toHaveLength(1);
    expect(rotations[0].members.map((member) => member.userId)).toEqual([
      TEST_USER_ID,
      TEST_OTHER_USER_ID,
    ]);
    expect(decryptContactsData(contactsBlob).contacts.get(TEST_OTHER_USER_ID)).toMatchObject({
      trust: 'tofu',
      fingerprint: fingerprintOf(bob()),
    });
    expect((await rotate([])).result.result).toBe('done');
  });

  it('removes them and changes the key without them', async () => {
    const { result } = await rotate(['remove'], {
      confirmed: [TEST_USER_ID, TEST_OTHER_USER_ID],
    });

    expect(result.result).toBe('done');
    expect(removals).toEqual([TEST_OTHER_USER_ID]);
    expect(rotations[0].members.map((member) => member.userId)).toEqual([TEST_USER_ID]);
  });

  it('offers removal, not keeping, when their keys changed', async () => {
    serveContacts([
      [
        TEST_OTHER_USER_ID,
        {
          fingerprint: fingerprintOf(mallory()),
          trust: 'verified',
          pinnedAt: '2026-12-01T10:00:00Z',
        },
      ],
    ]);

    const kept = await rotate(['keep']);
    expect(kept.asked).toMatchObject([{ reason: 'keyChanged' }]);
    expect(kept.result).toEqual({ result: 'failed' });
    expect(rotations).toEqual([]);

    expect((await rotate(['remove'])).result.result).toBe('done');
  });
});

describe('a member list without a signature', () => {
  it('is refused, and nobody on it gets a key', async () => {
    served = makeTestVault({
      roster: [entry(alice(), 'manage'), entry(bob(), 'view')],
      signer: null,
    }).vault;
    listed = [row(alice()), row(bob(), 'PendingKey')];

    expect(summarizeVault(served).problem).toBe('rosterRefused');
    expect(await dispatch(deliverPendingKeys(served))).toEqual([]);
    expect((await rotate(['keep'])).result).toMatchObject({
      result: 'stopped',
      reason: 'rosterRefused',
    });

    expect(keysSent).toEqual([]);
    expect(rotations).toEqual([]);
  });
});
