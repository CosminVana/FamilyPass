import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing, type PinnedContact, toBase64 } from '~/crypto';
import { acceptRevision, rememberRevisions } from '~/hooks/useSeenItems';
import { api } from '~/store';
import { makeTestAccount, TEST_USER_ID, type TestAccount, unlockTestKeyRing } from '~/test/crypto';
import { fingerprintOf, publicKeysOf } from '~/test/grants';

import {
  canShareWith,
  contactsStore,
  decryptContactsData,
  encryptContactsData,
  loadContacts,
  lookupPerson,
  markVerified,
  rejectFingerprint,
  repairContacts,
  resolvePerson,
  updateContacts,
} from '..';

const BOB_ID = '7a7a7a7a-0000-4000-8000-000000000001';
const OTHER_ID = '7a7a7a7a-0000-4000-8000-000000000002';
const EMAIL = 'bob@example.com';
const bob = () => makeTestAccount('bob', BOB_ID);

let person: { account: TestAccount; email: string };
let blob: string | null;
let rowVersion: number;
let conflictWith: (() => string | null) | undefined;
let device: Map<string, string>;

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

const pinOfBob = (overrides: Partial<PinnedContact> = {}): PinnedContact => ({
  fingerprint: fingerprintOf(bob()),
  trust: 'verified',
  pinnedAt: '2026-12-01T10:00:00.000Z',
  verifiedAt: '2026-12-02T10:00:00.000Z',
  email: EMAIL,
  ...overrides,
});
const documentOf = (version: number, pins: [string, PinnedContact][] = []) =>
  encryptContactsData({
    contacts: new Map(pins),
    vaults: new Map(),
    forgotten: new Map(),
    version,
  });
const unreadable = () => toBase64(new Uint8Array(80));
const relock = async () => {
  keyRing.lock();
  await unlockTestKeyRing();
};
const lookUp = async (target: { email: string } | { userId: string }) => {
  const result = await dispatch(lookupPerson(target));
  if (result.status !== 'found') throw new Error('Expected a person.');
  return result.person;
};

beforeEach(async () => {
  device = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => device.get(key) ?? null,
    setItem: (key: string, value: string) => device.set(key, value),
  });
  await unlockTestKeyRing();
  person = { account: bob(), email: EMAIL };
  rowVersion = 1;
  conflictWith = undefined;
  blob = documentOf(5, [[BOB_ID, pinOfBob()]]);

  const answer = () => ({ ...publicKeysOf(person.account), email: person.email });
  stub(api.endpoints.lookupUser, answer);
  stub(api.endpoints.userKeys, answer);
  stub(api.endpoints.reportActivity, () => undefined);
  stub(api.endpoints.accountKeys, () => ({
    userId: TEST_USER_ID,
    accountKeyVersion: 1,
    encryptedContacts: blob,
    rowVersion: String(rowVersion),
  }));
  stub(
    api.endpoints.updateContacts,
    (input: { encryptedContacts: string; expectedRowVersion: string }) => {
      if (conflictWith) {
        blob = conflictWith();
        rowVersion += 1;
        conflictWith = undefined;
      }
      if (input.expectedRowVersion !== String(rowVersion))
        throw Object.assign(new Error('HTTP 409'), {
          status: 409,
          data: { result: { encryptedContacts: blob, rowVersion: String(rowVersion) } },
        });
      blob = input.encryptedContacts;
      rowVersion += 1;
      return { encryptedContacts: blob, rowVersion: String(rowVersion) };
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  keyRing.lock();
});

describe('a known email under another user ID', () => {
  it.each(['verified', 'rejected', 'tofu'] as const)(
    'blocks sharing when the earlier account is %s',
    async (trust) => {
      const pin = pinOfBob({ trust });
      blob = documentOf(5, [[BOB_ID, pin]]);
      person = { account: makeTestAccount('mallory', OTHER_ID), email: 'Bob@Example.com' };

      const found = await lookUp({ email: EMAIL });
      const resolved = await dispatch(resolvePerson({ email: EMAIL }));

      expect(found.state).toBe('changed');
      expect(found.previousPin).toEqual(pin);
      expect(canShareWith(found.state)).toBe(false);
      expect(resolved).toMatchObject({ person: { state: 'changed' } });
      expect(decryptContactsData(blob).contacts).toEqual(new Map([[BOB_ID, pin]]));
    },
  );

  it('blocks someone the server lists by user ID with that email', async () => {
    person = { account: makeTestAccount('mallory', OTHER_ID), email: EMAIL };

    expect((await lookUp({ userId: OTHER_ID })).state).toBe('changed');
  });

  it('blocks when the email leads to another person the user already compared', async () => {
    const mallory = makeTestAccount('mallory', OTHER_ID);
    blob = documentOf(5, [
      [OTHER_ID, pinOfBob({ fingerprint: fingerprintOf(mallory), email: 'mallory@example.com' })],
    ]);
    person = { account: mallory, email: EMAIL };

    expect((await lookUp({ email: EMAIL })).state).toBe('changed');
  });

  it('keeps the earlier account usable after the other one was rejected', async () => {
    person = { account: makeTestAccount('mallory', OTHER_ID), email: EMAIL };
    await dispatch(rejectFingerprint(await lookUp({ email: EMAIL })));
    expect((await lookUp({ email: EMAIL })).state).toBe('rejected');

    person = { account: bob(), email: EMAIL };
    expect((await lookUp({ email: EMAIL })).state).toBe('verifiedMatch');
  });
});

describe('seen items', () => {
  it('saves the highest version, and a version the user accepted, next to the pins', async () => {
    const id = '5a5a5a5a-0000-4000-8000-000000000001';

    await dispatch(rememberRevisions([{ id, revision: 5 }]));
    await dispatch(rememberRevisions([{ id, revision: 4 }]));
    expect(decryptContactsData(blob).items).toEqual(new Map([[id, { revision: 5 }]]));

    await relock();
    await dispatch(acceptRevision({ id, revision: 3 }));
    expect(decryptContactsData(blob)).toMatchObject({
      contacts: new Map([[BOB_ID, pinOfBob()]]),
      items: new Map([[id, { revision: 3, accepted: 1 }]]),
      version: 7,
    });
  });
});

describe('comparing again', () => {
  it('moves the email to a new account the user compared', async () => {
    const other = makeTestAccount('bob-again', OTHER_ID);
    person = { account: other, email: EMAIL };
    await dispatch(markVerified(await lookUp({ email: EMAIL })));

    expect((await lookUp({ email: EMAIL })).state).toBe('verifiedMatch');
    const { contacts } = decryptContactsData(blob);
    expect(contacts.get(OTHER_ID)).toMatchObject({ trust: 'verified', email: EMAIL });
    expect(contacts.get(BOB_ID)?.email).toBeUndefined();
    expect(contacts.get(BOB_ID)?.formerEmail).toBe(EMAIL);

    person = { account: bob(), email: EMAIL };
    expect((await lookUp({ email: EMAIL })).state).toBe('changed');
  });

  it('accepts a new email of a known account once compared', async () => {
    person = { account: bob(), email: 'bob@new.example.com' };
    const changed = await lookUp({ email: 'bob@new.example.com' });
    expect(changed).toMatchObject({ state: 'changed', change: 'email' });

    await dispatch(markVerified(changed));

    expect((await lookUp({ email: 'bob@new.example.com' })).state).toBe('verifiedMatch');
  });

  it('does not let someone listed under a new email stop work that goes by user ID', async () => {
    person = { account: bob(), email: 'bob@new.example.com' };

    expect((await lookUp({ userId: BOB_ID })).state).toBe('verifiedMatch');
  });

  it('learns the email of someone pinned without one', async () => {
    blob = documentOf(5, [[BOB_ID, pinOfBob({ email: undefined })]]);

    await dispatch(resolvePerson({ email: EMAIL }));

    expect(decryptContactsData(blob).contacts.get(BOB_ID)?.email).toBe(EMAIL);
  });

  it('opens someone by user ID who is only reachable by the email that was looked up', async () => {
    stub(api.endpoints.userKeys, () => {
      throw Object.assign(new Error('HTTP 404'), { status: 404 });
    });
    expect(await dispatch(lookupPerson({ userId: BOB_ID }))).toEqual({ status: 'notFound' });

    await lookUp({ email: EMAIL });

    expect((await lookUp({ userId: BOB_ID })).userId).toBe(BOB_ID);
  });
});

describe('contacts the server takes away', () => {
  const neverNew = async () => {
    const state = await lookUp({ email: EMAIL }).then(
      (found) => found.state,
      () => 'refused',
    );
    expect(state).not.toBe('new');
  };

  it('refuses a missing document', async () => {
    blob = null;

    await expect(dispatch(loadContacts())).rejects.toMatchObject({ reason: 'missing' });
    await neverNew();
  });

  it('refuses an older document than this device has seen, also after unlocking again', async () => {
    await dispatch(loadContacts());
    await relock();
    blob = documentOf(4);

    await expect(dispatch(loadContacts())).rejects.toMatchObject({ reason: 'outdated' });
    await neverNew();
  });

  it.each([
    ['a missing document', () => null],
    ['an older document', () => documentOf(4)],
    ['an unreadable document', unreadable],
    ['a document of the same age without the pin', () => documentOf(5)],
    ['a newer document without the pin', () => documentOf(9)],
  ])('keeps a verified contact when a save is answered with %s', async (_, theirs) => {
    await dispatch(loadContacts());
    conflictWith = theirs;

    await dispatch(updateContacts(() => undefined)).catch(() => undefined);

    await neverNew();
    expect(contactsStore.getSnapshot().contacts.get(BOB_ID)).toEqual(pinOfBob());
  });
});

describe('repairContacts', () => {
  it('starts a new list when nothing is left, newer than everything seen before', async () => {
    await dispatch(loadContacts());
    await relock();
    blob = null;
    await dispatch(loadContacts()).catch(() => undefined);
    expect(contactsStore.getSnapshot().problem).toBe('missing');

    await dispatch(repairContacts());

    expect(contactsStore.getSnapshot().status).toBe('ready');
    expect(contactsStore.getSnapshot().problem).toBeUndefined();
    expect(decryptContactsData(blob).version).toBeGreaterThan(5);
  });

  it('takes what an older list still holds, and is not refused afterwards', async () => {
    await dispatch(loadContacts());
    await relock();
    blob = documentOf(3, [[BOB_ID, pinOfBob()]]);
    await expect(dispatch(loadContacts())).rejects.toMatchObject({ reason: 'outdated' });

    await dispatch(repairContacts());
    await relock();

    expect((await dispatch(loadContacts())).get(BOB_ID)).toEqual(pinOfBob());
  });

  it('puts back what this session still remembers', async () => {
    await dispatch(loadContacts());
    conflictWith = unreadable;
    await dispatch(updateContacts(() => undefined)).catch(() => undefined);
    expect(contactsStore.getSnapshot().problem).toBe('unreadable');

    await dispatch(repairContacts());

    expect(decryptContactsData(blob).contacts.get(BOB_ID)).toEqual(pinOfBob());
  });
});

describe('saving contacts', () => {
  it('raises the version with every save', async () => {
    await dispatch(updateContacts((draft) => draft.set(OTHER_ID, pinOfBob({ email: 'x@y.z' }))));
    expect(decryptContactsData(blob).version).toBe(6);
  });

  it('keeps a removed person removed when another device still had them', async () => {
    await dispatch(loadContacts());
    conflictWith = () => documentOf(6, [[BOB_ID, pinOfBob()]]);

    await dispatch(updateContacts((draft) => draft.delete(BOB_ID)));
    await relock();

    expect((await dispatch(loadContacts())).has(BOB_ID)).toBe(false);
    expect(decryptContactsData(blob).forgotten.has(BOB_ID)).toBe(true);
  });
});
