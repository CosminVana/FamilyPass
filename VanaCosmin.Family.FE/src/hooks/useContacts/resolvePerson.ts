import {
  CryptoError,
  fingerprint,
  fromBase64,
  keyRing,
  normalizeGuid,
  type PinnedContact,
  verifySelfSignature,
} from '~/crypto';
import { api, type ThunkResult, type UserPublicKeysResponse } from '~/store';

import { loadContacts, updateContacts } from './contacts';
import type { Contacts } from './contactsDocument';
import { contactsStore } from './contactsStore';
import { normalizeEmail } from './mergeContacts';

export type PersonTarget = { email: string } | { userId: string };

export type PersonState = 'new' | 'match' | 'verifiedMatch' | 'changed' | 'rejected';

export type PersonChange = 'keys' | 'account' | 'email';

export interface ResolvedPerson {
  userId: string;
  email: string | null;
  displayName: string | null;
  accountKeyVersion: number;
  encPublicKey: Uint8Array;
  sigPublicKey: Uint8Array;
  fingerprint: string;
  state: PersonState;
  change?: PersonChange;
  previousPin?: PinnedContact;
  isSelf: boolean;
}

export type PersonResolution = { status: 'found'; person: ResolvedPerson } | { status: 'notFound' };

export class PersonKeysError extends Error {
  readonly reason: 'badSignature' | 'wrongPerson';

  constructor(reason: 'badSignature' | 'wrongPerson') {
    super(`Untrusted public keys: ${reason}.`);
    this.name = 'PersonKeysError';
    this.reason = reason;
  }
}

export const canShareWith = (state: PersonState) =>
  state === 'new' || state === 'match' || state === 'verifiedMatch';

export const isCompared = (state: PersonState) => state === 'verifiedMatch';

export function compareWithPin(pin: PinnedContact | undefined, current: string): PersonState {
  if (!pin) return 'new';
  if (pin.fingerprint !== current) return 'changed';
  if (pin.trust === 'verified') return 'verifiedMatch';
  return pin.trust === 'rejected' ? 'rejected' : 'match';
}

type PinnedPerson = Pick<ResolvedPerson, 'userId' | 'email' | 'fingerprint'>;

function pinOfEmail(contacts: Contacts, { userId, email }: Omit<PinnedPerson, 'fingerprint'>) {
  const wanted = normalizeEmail(email);
  if (!wanted || normalizeEmail(contacts.get(userId)?.email) === wanted) return undefined;
  const others = [...contacts]
    .filter(([id, pin]) => id !== userId && normalizeEmail(pin.email) === wanted)
    .map(([, pin]) => pin);
  return others.find((pin) => pin.trust !== 'tofu') ?? others[0];
}

export function comparePerson(
  contacts: Contacts,
  person: PinnedPerson,
  { byEmail = false } = {},
): Pick<ResolvedPerson, 'state' | 'change' | 'previousPin'> {
  const pin = contacts.get(person.userId);
  const state = compareWithPin(pin, person.fingerprint);
  if (state === 'changed') return { state, change: 'keys', previousPin: pin };
  if (state === 'rejected') return { state, previousPin: pin };

  const earlier = pinOfEmail(contacts, person);
  if (earlier) return { state: 'changed', change: 'account', previousPin: earlier };
  if (byEmail && pin?.email && normalizeEmail(pin.email) !== normalizeEmail(person.email))
    return { state: 'changed', change: 'email', previousPin: pin };
  return { state, previousPin: pin };
}

const isNotFound = (error: unknown) =>
  !!error && typeof error === 'object' && 'status' in error && error.status === 404;

export function verifyPersonKeys(
  response: UserPublicKeysResponse,
  target: PersonTarget,
): Omit<ResolvedPerson, 'state' | 'change' | 'previousPin' | 'isSelf'> {
  let userId: string;
  let encPublicKey: Uint8Array;
  let sigPublicKey: Uint8Array;
  let signature: Uint8Array;
  try {
    userId = normalizeGuid(response.userId);
    encPublicKey = fromBase64(response.publicEncryptionKey);
    sigPublicKey = fromBase64(response.publicSigningKey);
    signature = fromBase64(response.publicKeySignature);
  } catch (error) {
    if (error instanceof CryptoError) throw new PersonKeysError('badSignature');
    throw error;
  }

  const asked =
    'userId' in target
      ? normalizeGuid(target.userId) === userId
      : normalizeEmail(target.email) === normalizeEmail(response.email);
  if (!asked) throw new PersonKeysError('wrongPerson');

  const version = response.accountKeyVersion;
  if (
    !Number.isSafeInteger(version) ||
    version < 1 ||
    !verifySelfSignature(userId, version, encPublicKey, sigPublicKey, signature)
  )
    throw new PersonKeysError('badSignature');

  return {
    userId,
    email: response.email,
    displayName: response.displayName,
    accountKeyVersion: version,
    encPublicKey,
    sigPublicKey,
    fingerprint: fingerprint(userId, encPublicKey, sigPublicKey),
  };
}

export const ownFingerprint = () =>
  fingerprint(keyRing.userId, keyRing.encPublicKey, keyRing.sigPublicKey);

const FRESH = { subscribe: false, forceRefetch: true };

const fetchPublicKeys =
  (target: PersonTarget): ThunkResult<Promise<UserPublicKeysResponse>> =>
  async (dispatch) => {
    if ('email' in target)
      return dispatch(api.endpoints.lookupUser.initiate(target.email.trim(), FRESH)).unwrap();
    const userId = normalizeGuid(target.userId);
    try {
      return await dispatch(api.endpoints.userKeys.initiate(userId, FRESH)).unwrap();
    } catch (error) {
      const email = contactsStore.lookedUpEmail(userId);
      if (!isNotFound(error) || !email) throw error;
      return dispatch(api.endpoints.lookupUser.initiate(email, FRESH)).unwrap();
    }
  };

export const lookupPerson =
  (
    target: PersonTarget,
    { byEmail = 'email' in target } = {},
  ): ThunkResult<Promise<PersonResolution>> =>
  async (dispatch) => {
    const contacts = await dispatch(loadContacts());

    let response: UserPublicKeysResponse;
    try {
      response = await dispatch(fetchPublicKeys(target));
    } catch (error) {
      if (isNotFound(error)) return { status: 'notFound' };
      throw error;
    }

    const keys = verifyPersonKeys(response, target);
    if ('email' in target) contactsStore.rememberLookup(keys.userId, target.email.trim());

    if (keys.userId === keyRing.userId) {
      const state = keys.fingerprint === ownFingerprint() ? 'verifiedMatch' : 'changed';
      return { status: 'found', person: { ...keys, state, isSelf: true } };
    }

    const comparison = comparePerson(contacts, keys, { byEmail });
    return { status: 'found', person: { ...keys, ...comparison, isSelf: false } };
  };

export function pinOnFirstUse(
  contacts: Map<string, PinnedContact>,
  person: Pick<ResolvedPerson, 'userId' | 'fingerprint' | 'email'>,
) {
  const pin = contacts.get(person.userId);
  if (pinOfEmail(contacts, person)) return;
  if (pin) {
    if (person.email && !pin.email && pin.fingerprint === person.fingerprint)
      contacts.set(person.userId, { ...pin, email: person.email });
    return;
  }
  contacts.set(person.userId, {
    fingerprint: person.fingerprint,
    trust: 'tofu',
    pinnedAt: new Date().toISOString(),
    ...(person.email ? { email: person.email } : {}),
  });
}

export const resolvePerson =
  (target: PersonTarget): ThunkResult<Promise<PersonResolution>> =>
  async (dispatch) => {
    const resolution = await dispatch(lookupPerson(target, { byEmail: true }));
    if (resolution.status !== 'found') return resolution;
    const { person } = resolution;
    const isPinned = !!person.previousPin && (!!person.previousPin.email || !person.email);
    if (person.isSelf || !canShareWith(person.state) || isPinned) return resolution;

    const saved: Contacts = await dispatch(updateContacts((draft) => pinOnFirstUse(draft, person)));
    const pin = saved.get(person.userId);
    if (person.state === 'new' && pin?.trust === 'tofu' && pin.fingerprint === person.fingerprint)
      return resolution;
    return {
      status: 'found',
      person: { ...person, ...comparePerson(saved, person, { byEmail: true }) },
    };
  };

export const isStillCompared =
  (
    person: Pick<ResolvedPerson, 'userId' | 'email' | 'fingerprint' | 'isSelf'>,
  ): ThunkResult<Promise<boolean>> =>
  async (dispatch) =>
    !person.isSelf &&
    isCompared(comparePerson(await dispatch(loadContacts()), person, { byEmail: true }).state);

function releaseEmail(contacts: Map<string, PinnedContact>, { userId, email }: ResolvedPerson) {
  const released = normalizeEmail(email);
  if (!released) return;
  for (const [id, pin] of contacts) {
    if (id === userId || pin.trust === 'rejected' || normalizeEmail(pin.email) !== released)
      continue;
    const { email: formerEmail, ...rest } = pin;
    contacts.set(id, { ...rest, formerEmail });
  }
}

export const markVerified = (person: ResolvedPerson): ThunkResult<Promise<Contacts>> =>
  updateContacts((draft) => {
    const existing = draft.get(person.userId);
    const now = new Date().toISOString();
    releaseEmail(draft, person);
    draft.set(person.userId, {
      fingerprint: person.fingerprint,
      trust: 'verified',
      pinnedAt: existing?.fingerprint === person.fingerprint ? existing.pinnedAt : now,
      verifiedAt: now,
      ...((person.email ?? existing?.email) ? { email: person.email ?? existing?.email } : {}),
    });
  });

export const rejectFingerprint =
  (person: ResolvedPerson): ThunkResult<Promise<{ reported: boolean }>> =>
  async (dispatch) => {
    await dispatch(
      updateContacts((draft) => {
        const existing = draft.get(person.userId);
        draft.set(person.userId, {
          fingerprint: person.fingerprint,
          trust: 'rejected',
          pinnedAt: new Date().toISOString(),
          ...((person.email ?? existing?.email) ? { email: person.email ?? existing?.email } : {}),
        });
      }),
    );
    try {
      await dispatch(
        api.endpoints.reportActivity.initiate({
          action: 'fingerprintMismatch',
          targetUserId: person.userId,
        }),
      ).unwrap();
      return { reported: true };
    } catch {
      return { reported: false };
    }
  };
