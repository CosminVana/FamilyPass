import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  aadContacts,
  fromBase64,
  keyRing,
  type KnownVault,
  type PinnedContact,
  toBase64,
} from '~/crypto';
import { decrypt, encrypt } from '~/crypto/aead';
import { decryptJson, encryptJson } from '~/crypto/padding';
import {
  makeTestAccount,
  TEST_OTHER_USER_ID,
  TEST_USER_ID,
  unlockTestKeyRing,
} from '~/test/crypto';

import {
  decryptContactsData,
  encryptContactsData,
  encryptContactsFor,
  NO_CONTACTS,
  openContacts,
} from '../contactsDocument';
import { ContactsError } from '../contactsError';

const RADU = '7a7a7a7a-0000-4000-8000-000000000001';
const pin: PinnedContact = {
  fingerprint: '50391 17264 88015 42937 06158 73420 29846 61573',
  trust: 'verified',
  pinnedAt: '2026-12-01T10:00:00.000Z',
  verifiedAt: '2026-12-02T10:00:00.000Z',
  email: 'radu@example.com',
};
const ITEM = '5a5a5a5a-0000-4000-8000-000000000001';
const INVITATION = '5b5b5b5b-0000-4000-8000-000000000002';
const VAULT = '00112233-4455-6677-8899-aabbccddeeff';
const known: KnownVault = {
  keyVersion: 3,
  rosterVersion: 7,
  keyHash: 'ab'.repeat(32),
  managers: { [RADU]: pin.fingerprint },
  rosterHash: 'cd'.repeat(32),
};
const accountKey = () => makeTestAccount().accountKey;

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

describe('contacts document', () => {
  it('refuses to treat a missing document as no pins', () => {
    expect(() => decryptContactsData(null)).toThrow(new ContactsError('missing'));
  });

  it('refuses a document older than the device has seen, and accepts the same or a newer one', () => {
    const blob = encryptContactsData({ contacts: new Map(), vaults: new Map(), version: 4 });

    expect(() => openContacts(blob, 5)).toThrow(new ContactsError('outdated'));
    expect(openContacts(blob, 4).version).toBe(4);
    expect(openContacts(blob, 3).version).toBe(4);
  });

  it('creates an empty first document for a new account', () => {
    const blob = encryptContactsFor({
      accountKey: accountKey(),
      userId: TEST_USER_ID,
      accountKeyVersion: 1,
    });

    expect(decryptContactsData(blob)).toEqual({ ...NO_CONTACTS, version: 1 });
  });

  it('round-trips the pins under AK with the contacts AAD, padded', () => {
    const blob = encryptContactsData({ contacts: new Map([[RADU, pin]]), vaults: new Map() });

    expect(decryptContactsData(blob).contacts).toEqual(new Map([[RADU, pin]]));
    const opened = decryptJson(accountKey(), fromBase64(blob), aadContacts(TEST_USER_ID, 1));
    expect(opened).toEqual({ version: 1, contacts: { [RADU]: pin } });
    expect(decrypt(accountKey(), fromBase64(blob), aadContacts(TEST_USER_ID, 1)).length % 256).toBe(
      0,
    );
  });

  it('round-trips the known vaults, seen items, removed pins, invitation plans and version', () => {
    const data = {
      contacts: new Map([[RADU, pin]]),
      vaults: new Map([[VAULT, known]]),
      items: new Map([[ITEM, { revision: 3, accepted: 1 }]]),
      forgotten: new Map([[TEST_OTHER_USER_ID, '2026-12-03T10:00:00.000Z']]),
      plans: new Map([
        [
          INVITATION,
          {
            email: 'radu@example.com',
            vaults: { [VAULT]: 'Edit' as const },
            savedAt: '2026-12-04T10:00:00.000Z',
          },
        ],
      ]),
      version: 6,
    };

    expect(decryptContactsData(encryptContactsData(data))).toEqual(data);
  });

  it('opens a document saved before vaults were remembered', () => {
    const blob = toBase64(
      encryptJson(accountKey(), { contacts: { [RADU]: pin } }, aadContacts(TEST_USER_ID, 1)),
    );

    expect(decryptContactsData(blob)).toEqual({
      contacts: new Map([[RADU, pin]]),
      vaults: new Map(),
      items: new Map(),
      forgotten: new Map(),
      plans: new Map(),
      version: 0,
    });
  });

  it.each([
    ['another user', aadContacts(TEST_OTHER_USER_ID, 1)],
    ['another account key version', aadContacts(TEST_USER_ID, 2)],
    ['another purpose', `fam/v1/sk/${TEST_USER_ID}/enc/1`],
  ])('refuses a blob encrypted for %s', (_, aad) => {
    const blob = toBase64(encryptJson(accountKey(), { contacts: {} }, aad));

    expect(() => decryptContactsData(blob)).toThrow();
  });

  it.each([
    ['not a document', 'just text'],
    ['no contacts', { pins: {} }],
    ['a key that is not a user ID', { contacts: { radu: pin } }],
    [
      'a fingerprint in the wrong format',
      { contacts: { [RADU]: { ...pin, fingerprint: '1234' } } },
    ],
    ['a damaged known vault', { contacts: {}, vaults: { [VAULT]: { ...known, keyHash: 'x' } } }],
    ['an unknown trust level', { contacts: { [RADU]: { ...pin, trust: 'maybe' } } }],
  ])('refuses %s instead of treating it as no pins', (_, document) => {
    const blob = toBase64(encryptJson(accountKey(), document, aadContacts(TEST_USER_ID, 1)));

    expect(() => decryptContactsData(blob)).toThrow();
  });

  it('refuses a blob that is not ciphertext at all', () => {
    expect(() => decryptContactsData(toBase64(new Uint8Array(80)))).toThrow();
    expect(() =>
      decryptContactsData(
        toBase64(encrypt(accountKey(), new Uint8Array(256), aadContacts(TEST_USER_ID, 1))),
      ),
    ).toThrow();
  });
});
