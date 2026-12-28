import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing, selfSignatureMessage, toBase64 } from '~/crypto';
import { setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { unlockTestKeyRing } from '~/test/crypto';
import {
  getMockActivity,
  getMockServerAccount,
  setMockServerContacts,
} from '~/test/handlers/account';
import { getMockLookups } from '~/test/handlers/users';
import {
  ANA_ID,
  decryptContacts,
  encryptContacts,
  makeTestPerson,
  RADU_ID,
  serveKeyRingAccount,
  servePeople,
  withBadSignature,
} from '~/test/people';
import { server } from '~/test/server';

import { ContactsError, loadContacts } from '../contacts';
import { contactsStore } from '../contactsStore';
import {
  canShareWith,
  compareWithPin,
  markVerified,
  ownFingerprint,
  PersonKeysError,
  type PersonResolution,
  rejectFingerprint,
  type ResolvedPerson,
  resolvePerson,
} from '../resolvePerson';

let store: ReturnType<typeof setupStore>;
const radu = () => makeTestPerson();
const raduRotated = () => makeTestPerson({ label: 'radu-new-keys', accountKeyVersion: 2 });
const ana = () =>
  makeTestPerson({
    label: 'ana',
    userId: ANA_ID,
    email: 'ana@example.com',
    displayName: 'Ana Vana',
  });

const serverContacts = () => decryptContacts(getMockServerAccount()!.keys.encryptedContacts);

const found = (result: PersonResolution): ResolvedPerson => {
  if (result.status !== 'found') throw new Error(`Expected a person, got ${result.status}.`);
  return result.person;
};

const newSession = async () => {
  keyRing.lock();
  await unlockTestKeyRing();
};

beforeEach(async () => {
  await unlockTestKeyRing();
  serveKeyRingAccount();
  store = setupStore({ auth: { status: 'signedIn' } });
});
afterEach(() => keyRing.lock());

describe('compareWithPin and canShareWith', () => {
  const fp = '11111 22222 33333 44444 55555 66666 77777 88888';
  const pin = (trust: 'tofu' | 'verified' | 'rejected', fingerprint = fp) => ({
    fingerprint,
    trust,
    pinnedAt: '2026-12-01T00:00:00Z',
  });

  it.each([
    ['no pin', undefined, 'new', true],
    ['the same fingerprint, never compared', pin('tofu'), 'match', true],
    ['the same fingerprint, compared', pin('verified'), 'verifiedMatch', true],
    ['the same fingerprint, rejected', pin('rejected'), 'rejected', false],
    [
      'another fingerprint than a compared pin',
      pin('verified', fp.replace('1', '9')),
      'changed',
      false,
    ],
    ['another fingerprint than a TOFU pin', pin('tofu', fp.replace('1', '9')), 'changed', false],
  ] as const)('%s → %s', (_, existing, state, shareable) => {
    expect(compareWithPin(existing, fp)).toBe(state);
    expect(canShareWith(state)).toBe(shareable);
  });
});

describe('resolvePerson', () => {
  it('pins a person seen for the first time (TOFU) and saves the pin encrypted', async () => {
    servePeople(radu());

    const person = found(await store.dispatch(resolvePerson({ email: 'Radu@Example.com ' })));

    expect(person.state).toBe('new');
    expect(person.userId).toBe(RADU_ID);
    expect(person.fingerprint).toBe(radu().fingerprint);
    expect(person.previousPin).toBeUndefined();
    expect(getMockLookups()).toEqual(['Radu@Example.com']);
    const pin = serverContacts().get(RADU_ID);
    expect(pin).toMatchObject({
      fingerprint: radu().fingerprint,
      trust: 'tofu',
      email: 'radu@example.com',
    });
    expect(contactsStore.getSnapshot().contacts.get(RADU_ID)).toEqual(pin);
  });

  it('matches the pin on the next lookup, by email or by ID', async () => {
    servePeople(radu());
    await store.dispatch(resolvePerson({ email: 'radu@example.com' }));

    expect(found(await store.dispatch(resolvePerson({ email: 'radu@example.com' }))).state).toBe(
      'match',
    );
    expect(
      found(await store.dispatch(resolvePerson({ userId: RADU_ID.toUpperCase() }))).state,
    ).toBe('match');
  });

  it('keeps the pins across sign-ins on other devices (they are in the encrypted contacts)', async () => {
    servePeople(radu());
    await store.dispatch(
      markVerified(found(await store.dispatch(resolvePerson({ userId: RADU_ID })))),
    );

    await newSession();
    expect(contactsStore.getSnapshot().status).toBe('idle');
    const otherDevice = setupStore({ auth: { status: 'signedIn' } });

    expect(found(await otherDevice.dispatch(resolvePerson({ userId: RADU_ID }))).state).toBe(
      'verifiedMatch',
    );
  });

  it('reports a changed fingerprint without replacing the pin, and blocks sharing', async () => {
    servePeople(radu());
    const first = found(await store.dispatch(resolvePerson({ userId: RADU_ID })));
    await store.dispatch(markVerified(first));
    const pinned = serverContacts().get(RADU_ID);
    servePeople(raduRotated());

    const person = found(await store.dispatch(resolvePerson({ userId: RADU_ID })));

    expect(person.state).toBe('changed');
    expect(canShareWith(person.state)).toBe(false);
    expect(person.fingerprint).toBe(raduRotated().fingerprint);
    expect(person.fingerprint).not.toBe(radu().fingerprint);
    expect(person.previousPin).toEqual(pinned);
    expect(serverContacts().get(RADU_ID)).toEqual(pinned);
  });

  it('treats keys whose self-signature does not verify as an attack: error, nothing pinned', async () => {
    servePeople(withBadSignature(radu()));

    await expect(store.dispatch(resolvePerson({ email: 'radu@example.com' }))).rejects.toEqual(
      new PersonKeysError('badSignature'),
    );
    expect(getMockServerAccount()!.keys.encryptedContacts).toBeNull();
    expect(contactsStore.getSnapshot().contacts.size).toBe(0);
  });

  it('refuses keys signed for another key version than the one served', async () => {
    const person = radu();
    servePeople({ ...person, response: { ...person.response, accountKeyVersion: 2 } });

    await expect(store.dispatch(resolvePerson({ userId: RADU_ID }))).rejects.toEqual(
      new PersonKeysError('badSignature'),
    );
  });

  it('refuses keys of someone else than the person asked for', async () => {
    server.use(
      http.get(`${MOCK_BASE_URL}/users/lookup`, () => HttpResponse.json(ana().response)),
      http.get(`${MOCK_BASE_URL}/users/:userId/keys`, () => HttpResponse.json(ana().response)),
    );

    await expect(store.dispatch(resolvePerson({ email: 'radu@example.com' }))).rejects.toEqual(
      new PersonKeysError('wrongPerson'),
    );
    await expect(store.dispatch(resolvePerson({ userId: RADU_ID }))).rejects.toEqual(
      new PersonKeysError('wrongPerson'),
    );
    expect(getMockServerAccount()!.keys.encryptedContacts).toBeNull();
  });

  it('says when no account uses the email, and pins nothing', async () => {
    servePeople(radu());

    await expect(store.dispatch(resolvePerson({ email: 'nobody@example.com' }))).resolves.toEqual({
      status: 'notFound',
    });
    expect(getMockServerAccount()!.keys.encryptedContacts).toBeNull();
  });

  it('compares the user with their own keys and never pins them', async () => {
    servePeople({
      fingerprint: ownFingerprint(),
      response: {
        userId: keyRing.userId,
        email: 'me@example.com',
        displayName: null,
        publicEncryptionKey: toBase64(keyRing.encPublicKey),
        publicSigningKey: toBase64(keyRing.sigPublicKey),
        publicKeySignature: toBase64(
          keyRing.sign(
            selfSignatureMessage(keyRing.userId, 1, keyRing.encPublicKey, keyRing.sigPublicKey),
          ),
        ),
        accountKeyVersion: 1,
      },
    });

    const me = found(await store.dispatch(resolvePerson({ userId: keyRing.userId })));

    expect(me.isSelf).toBe(true);
    expect(me.state).toBe('verifiedMatch');
    expect(getMockServerAccount()!.keys.encryptedContacts).toBeNull();
  });

  it('fails closed when the pins do not decrypt: no lookup, nothing trusted on first use', async () => {
    serveKeyRingAccount(toBase64(new Uint8Array(120).fill(1)));
    servePeople(radu());

    await expect(store.dispatch(resolvePerson({ email: 'radu@example.com' }))).rejects.toEqual(
      new ContactsError('unreadable'),
    );
    expect(getMockLookups()).toEqual([]);
    expect(contactsStore.getSnapshot().status).toBe('failed');
  });

  it('keeps the pins another device saved meanwhile (409, applied again on top)', async () => {
    servePeople(radu(), ana());
    await store.dispatch(loadContacts());
    setMockServerContacts(
      encryptContacts(
        new Map([
          [
            ANA_ID,
            {
              fingerprint: ana().fingerprint,
              trust: 'verified' as const,
              pinnedAt: '2026-12-01T00:00:00Z',
            },
          ],
        ]),
      ),
    );

    const person = found(await store.dispatch(resolvePerson({ userId: RADU_ID })));

    expect(person.state).toBe('new');
    const saved = serverContacts();
    expect(saved.get(ANA_ID)?.trust).toBe('verified');
    expect(saved.get(RADU_ID)?.trust).toBe('tofu');
    expect(found(await store.dispatch(resolvePerson({ userId: ANA_ID }))).state).toBe(
      'verifiedMatch',
    );
  });

  it('forgets the pins when the key ring locks', async () => {
    servePeople(radu());
    await store.dispatch(resolvePerson({ userId: RADU_ID }));
    expect(contactsStore.getSnapshot().contacts.size).toBe(1);

    keyRing.lock();

    expect(contactsStore.getSnapshot()).toEqual({ status: 'idle', contacts: new Map() });
    await expect(store.dispatch(loadContacts())).rejects.toEqual(new ContactsError('locked'));
  });
});

describe('markVerified and rejectFingerprint', () => {
  it('"They match" pins the current fingerprint as verified, replacing a changed one', async () => {
    servePeople(radu());
    await store.dispatch(resolvePerson({ userId: RADU_ID }));
    servePeople(raduRotated());
    const changed = found(await store.dispatch(resolvePerson({ userId: RADU_ID })));

    await store.dispatch(markVerified(changed));

    expect(serverContacts().get(RADU_ID)).toMatchObject({
      fingerprint: raduRotated().fingerprint,
      trust: 'verified',
    });
    expect(serverContacts().get(RADU_ID)?.verifiedAt).toBeTruthy();
    expect(found(await store.dispatch(resolvePerson({ userId: RADU_ID }))).state).toBe(
      'verifiedMatch',
    );
  });

  it('"They don\'t match" blocks these keys, reports the mismatch and is kept on every device', async () => {
    servePeople(radu());
    const person = found(await store.dispatch(resolvePerson({ userId: RADU_ID })));

    await expect(store.dispatch(rejectFingerprint(person))).resolves.toEqual({ reported: true });

    expect(serverContacts().get(RADU_ID)).toMatchObject({
      fingerprint: radu().fingerprint,
      trust: 'rejected',
    });
    expect(getMockActivity()).toEqual([{ action: 'fingerprintMismatch', targetUserId: RADU_ID }]);
    await newSession();
    const again = found(
      await setupStore({ auth: { status: 'signedIn' } }).dispatch(
        resolvePerson({ userId: RADU_ID }),
      ),
    );
    expect(again.state).toBe('rejected');
    expect(canShareWith(again.state)).toBe(false);
  });
});
