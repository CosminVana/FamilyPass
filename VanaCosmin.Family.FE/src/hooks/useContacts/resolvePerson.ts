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

export type PersonTarget = { email: string } | { userId: string };

export type PersonState = 'new' | 'match' | 'verifiedMatch' | 'changed' | 'rejected';

export interface ResolvedPerson {
  userId: string;
  email: string | null;
  displayName: string | null;
  accountKeyVersion: number;
  encPublicKey: Uint8Array;
  sigPublicKey: Uint8Array;
  fingerprint: string;
  state: PersonState;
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

export function compareWithPin(pin: PinnedContact | undefined, current: string): PersonState {
  if (!pin) return 'new';
  if (pin.fingerprint !== current) return 'changed';
  if (pin.trust === 'verified') return 'verifiedMatch';
  return pin.trust === 'rejected' ? 'rejected' : 'match';
}

const isNotFound = (error: unknown) =>
  !!error && typeof error === 'object' && 'status' in error && error.status === 404;

export function verifyPersonKeys(
  response: UserPublicKeysResponse,
  target: PersonTarget,
): Omit<ResolvedPerson, 'state' | 'previousPin' | 'isSelf'> {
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
      : target.email.trim().toLowerCase() === response.email?.trim().toLowerCase();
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

export const lookupPerson =
  (target: PersonTarget): ThunkResult<Promise<PersonResolution>> =>
  async (dispatch) => {
    const contacts = await dispatch(loadContacts());

    let response: UserPublicKeysResponse;
    try {
      response = await dispatch(
        'email' in target
          ? api.endpoints.lookupUser.initiate(target.email.trim(), {
              subscribe: false,
              forceRefetch: true,
            })
          : api.endpoints.userKeys.initiate(normalizeGuid(target.userId), {
              subscribe: false,
              forceRefetch: true,
            }),
      ).unwrap();
    } catch (error) {
      if (isNotFound(error)) return { status: 'notFound' };
      throw error;
    }

    const keys = verifyPersonKeys(response, target);

    if (keys.userId === keyRing.userId) {
      const state = keys.fingerprint === ownFingerprint() ? 'verifiedMatch' : 'changed';
      return { status: 'found', person: { ...keys, state, isSelf: true } };
    }

    const previousPin = contacts.get(keys.userId);
    const state = compareWithPin(previousPin, keys.fingerprint);
    return { status: 'found', person: { ...keys, state, previousPin, isSelf: false } };
  };

export function pinOnFirstUse(
  contacts: Map<string, PinnedContact>,
  person: Pick<ResolvedPerson, 'userId' | 'fingerprint' | 'email'>,
) {
  if (contacts.has(person.userId)) return;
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
    const resolution = await dispatch(lookupPerson(target));
    if (resolution.status !== 'found') return resolution;
    const { person } = resolution;
    if (person.isSelf || person.state !== 'new') return resolution;

    const saved: Contacts = await dispatch(updateContacts((draft) => pinOnFirstUse(draft, person)));
    const pin = saved.get(person.userId);
    if (pin?.trust === 'tofu' && pin.fingerprint === person.fingerprint) return resolution;
    return {
      status: 'found',
      person: { ...person, state: compareWithPin(pin, person.fingerprint) },
    };
  };

export const markVerified = (person: ResolvedPerson): ThunkResult<Promise<Contacts>> =>
  updateContacts((draft) => {
    const existing = draft.get(person.userId);
    const now = new Date().toISOString();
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
