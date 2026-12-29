import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { aadVaultRoster, decryptJson, fromBase64, keyRing, type VaultRoster } from '~/crypto';
import {
  decryptContactsData,
  encryptContactsData,
  type PersonState,
  type ResolvedPerson,
} from '~/hooks/useContacts';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import { api } from '~/store';
import {
  makeTestAccount,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  unlockTestKeyRing,
} from '~/test/crypto';
import { fingerprintOf } from '~/test/grants';
import { makeTestVault } from '~/test/items';

import type { PlannedInvite } from '../invitations';
import { sendPlannedInvites } from '../plannedInvites';

let contactsBlob: string;
let sent: { vaultId: string; userId: string; permission: string; encryptedRoster: string }[];
let inviteFails: boolean;

const dispatch = ((action: unknown) =>
  typeof action === 'function' ? (action as (d: unknown) => unknown)(dispatch) : action) as <T>(
  action: T,
) => T extends (...args: never[]) => infer R ? R : T;

const stub = (endpoint: { initiate: unknown }, answer: (input: never) => unknown) =>
  vi
    .spyOn(endpoint as { initiate: (input: never) => unknown }, 'initiate')
    .mockImplementation((input) => () => ({
      unwrap: () => new Promise((resolve) => resolve(answer(input))),
    }));

const noContacts = () => encryptContactsData({ contacts: new Map(), vaults: new Map() });

const bob = (state: PersonState = 'new'): ResolvedPerson => {
  const account = makeTestAccount('bob', TEST_OTHER_USER_ID);
  return {
    userId: TEST_OTHER_USER_ID,
    email: 'bob@example.com',
    displayName: 'Bob',
    accountKeyVersion: 1,
    encPublicKey: account.encPublicKey,
    sigPublicKey: account.sigPublicKey,
    fingerprint: fingerprintOf(account),
    state,
    isSelf: false,
  };
};

const planned = (
  type: VaultSummary['type'] = 'Family',
): { invite: PlannedInvite; vaultKey: Uint8Array } => {
  const { vault, vaultKey } = makeTestVault();
  const summary = {
    id: vault.id,
    type,
    currentKeyVersion: 1,
    rosterVersion: 1,
    roster: [],
    removed: [],
  };
  return {
    vaultKey,
    invite: {
      userId: TEST_OTHER_USER_ID,
      vault: summary as unknown as VaultSummary,
      permission: 'Edit',
    },
  };
};

beforeEach(async () => {
  await unlockTestKeyRing();
  contactsBlob = noContacts();
  sent = [];
  inviteFails = false;
  stub(api.endpoints.accountKeys, () => ({
    userId: TEST_USER_ID,
    accountKeyVersion: 1,
    encryptedContacts: contactsBlob,
    rowVersion: 'v1',
  }));
  stub(api.endpoints.updateContacts, (input: { encryptedContacts: string }) => {
    contactsBlob = input.encryptedContacts;
    return { encryptedContacts: contactsBlob, rowVersion: 'v1' };
  });
  stub(api.endpoints.inviteVaultMember, (input: (typeof sent)[number]) => {
    if (inviteFails) throw Object.assign(new Error('HTTP 409'), { status: 409 });
    sent.push(input);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  keyRing.lock();
});

describe('sendPlannedInvites', () => {
  it('pins the confirmed person and invites them with the fingerprint that was shown', async () => {
    const { invite, vaultKey } = planned();

    expect(await dispatch(sendPlannedInvites(bob(), [invite]))).toBe('done');

    expect(decryptContactsData(contactsBlob).contacts.get(TEST_OTHER_USER_ID)).toMatchObject({
      fingerprint: bob().fingerprint,
      trust: 'tofu',
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ userId: TEST_OTHER_USER_ID, permission: 'Edit' });
    expect(
      decryptJson<VaultRoster>(
        vaultKey,
        fromBase64(sent[0].encryptedRoster),
        aadVaultRoster(invite.vault.id, 1, 2),
      ).members,
    ).toEqual([{ userId: TEST_OTHER_USER_ID, permission: 'edit', fingerprint: bob().fingerprint }]);
  });

  it.each(['changed', 'rejected'] as const)(
    'sends nothing when their keys are %s',
    async (state) => {
      expect(await dispatch(sendPlannedInvites(bob(state), [planned().invite]))).toBe('blocked');
      expect(sent).toEqual([]);
      expect(decryptContactsData(contactsBlob).contacts.size).toBe(0);
    },
  );

  it('sends nothing when another device pinned other keys meanwhile', async () => {
    contactsBlob = encryptContactsData({
      contacts: new Map([
        [
          TEST_OTHER_USER_ID,
          {
            fingerprint: fingerprintOf(makeTestAccount('mallory', TEST_OTHER_USER_ID)),
            trust: 'verified',
            pinnedAt: '2026-12-01T10:00:00Z',
          },
        ],
      ]),
      vaults: new Map(),
    });

    expect(await dispatch(sendPlannedInvites(bob(), [planned().invite]))).toBe('blocked');
    expect(sent).toEqual([]);
  });

  it('sends nothing when the email belongs to another known account meanwhile', async () => {
    contactsBlob = encryptContactsData({
      contacts: new Map([
        [
          '7a7a7a7a-0000-4000-8000-000000000002',
          {
            fingerprint: fingerprintOf(makeTestAccount('carol')),
            trust: 'verified',
            pinnedAt: '2026-12-01T10:00:00Z',
            email: 'bob@example.com',
          },
        ],
      ]),
      vaults: new Map(),
    });

    expect(await dispatch(sendPlannedInvites(bob(), [planned().invite]))).toBe('blocked');
    expect(sent).toEqual([]);
  });

  it('never invites to a personal vault, or someone else than the confirmed person', async () => {
    const { invite } = planned();

    expect(await dispatch(sendPlannedInvites(bob(), [planned('Personal').invite]))).toBe('partly');
    expect(await dispatch(sendPlannedInvites(bob(), [{ ...invite, userId: TEST_USER_ID }]))).toBe(
      'partly',
    );
    expect(sent).toEqual([]);
  });

  it('reports invitations that were not sent', async () => {
    inviteFails = true;
    expect(await dispatch(sendPlannedInvites(bob(), [planned().invite]))).toBe('partly');
  });
});
