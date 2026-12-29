import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import {
  decryptContactsData,
  encryptContactsData,
  isStillCompared,
  markVerified,
  type ResolvedPerson,
} from '~/hooks/useContacts';
import { api } from '~/store';
import {
  makeTestAccount,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  TEST_VAULT_ID,
  unlockTestKeyRing,
} from '~/test/crypto';
import { fingerprintOf } from '~/test/grants';

import { copyInvitationPlan, dismissInvitationPlans, saveInvitationPlan } from '../invitationPlans';

const FIRST = 'aaaaaaaa-0000-4000-8000-000000000001';
const SECOND = 'aaaaaaaa-0000-4000-8000-000000000002';
const EMAIL = 'bob@example.com';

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

let contactsBlob: string;
const plans = () => decryptContactsData(contactsBlob).plans;

beforeEach(async () => {
  await unlockTestKeyRing();
  contactsBlob = encryptContactsData({ contacts: new Map(), vaults: new Map() });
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
});
afterEach(() => {
  vi.restoreAllMocks();
  keyRing.lock();
});

const save = () =>
  dispatch(
    saveInvitationPlan(FIRST.toUpperCase(), EMAIL, [
      { vaultId: TEST_VAULT_ID, permission: 'Edit' },
    ]),
  );

describe('invitation plans', () => {
  it('are saved in the encrypted contacts', async () => {
    await save();

    expect(plans().get(FIRST)).toMatchObject({
      email: EMAIL,
      vaults: { [TEST_VAULT_ID]: 'Edit' },
    });
  });

  it('follow an invitation that is sent again to the same address, and no other', async () => {
    await save();

    await dispatch(copyInvitationPlan({ id: FIRST, email: 'mallory@example.com' }, SECOND));
    expect(plans().has(SECOND)).toBe(false);

    await dispatch(copyInvitationPlan({ id: FIRST, email: 'BOB@example.com' }, SECOND));
    expect(plans().get(SECOND)).toMatchObject({
      email: EMAIL,
      vaults: { [TEST_VAULT_ID]: 'Edit' },
    });
  });

  it('list no vaults once they are dismissed', async () => {
    await save();
    await dispatch(dismissInvitationPlans([FIRST], EMAIL));

    expect(plans().get(FIRST)?.vaults).toEqual({});
  });
});

describe('isStillCompared', () => {
  const person = (): ResolvedPerson => {
    const account = makeTestAccount('bob', TEST_OTHER_USER_ID);
    return {
      userId: account.userId,
      email: EMAIL,
      displayName: 'Bob',
      accountKeyVersion: 1,
      encPublicKey: account.encPublicKey,
      sigPublicKey: account.sigPublicKey,
      fingerprint: fingerprintOf(account),
      state: 'new',
      isSelf: false,
    };
  };

  it('needs a comparison of exactly these keys and this email', async () => {
    expect(await dispatch(isStillCompared(person()))).toBe(false);

    await dispatch(markVerified(person()));

    expect(await dispatch(isStillCompared(person()))).toBe(true);
    expect(await dispatch(isStillCompared({ ...person(), isSelf: true }))).toBe(false);
    expect(await dispatch(isStillCompared({ ...person(), email: 'other@example.com' }))).toBe(
      false,
    );
    expect(
      await dispatch(
        isStillCompared({
          ...person(),
          fingerprint: fingerprintOf(makeTestAccount('mallory', TEST_OTHER_USER_ID)),
        }),
      ),
    ).toBe(false);
  });
});
