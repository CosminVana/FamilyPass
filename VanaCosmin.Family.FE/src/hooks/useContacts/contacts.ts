import {
  type InvitationPlan,
  keyRing,
  type KnownVault,
  normalizeGuid,
  type PinnedContact,
  type SeenItem,
} from '~/crypto';
import { rememberKnownVersions } from '~/hooks/useVaultSummaries/integrity';
import { api, contactsConflict, type ThunkResult } from '~/store';

import {
  type Contacts,
  type ContactsData,
  decryptContactsData,
  encryptContactsData,
  NO_CONTACTS,
  openContacts,
} from './contactsDocument';
import { ContactsError, contactsProblemOf } from './contactsError';
import { contactsStore } from './contactsStore';
import { latestForgotten, latestPlans, mergeContacts, settleEmails } from './mergeContacts';
import { rememberContactsVersion, seenContactsVersion } from './seenContacts';

const MAX_SAVE_ATTEMPTS = 3;

const assertSession = (session: number) => {
  if (contactsStore.session !== session) throw new ContactsError('locked');
};

export const expectedContactsVersion = () =>
  Math.max(seenContactsVersion(keyRing.userId), contactsStore.getSnapshot().version);

export const mergeWithMemory = (data: ContactsData) =>
  mergeContacts(contactsStore.getSnapshot(), data);

const keep = (data: ContactsData, rowVersion: string, needsSaving = false) => {
  rememberContactsVersion(keyRing.userId, data.version);
  rememberKnownVersions(data.vaults);
  contactsStore.setData(data, rowVersion, needsSaving);
  return data;
};

const adopt = (opened: ContactsData, rowVersion: string) => {
  const { data, addsToTheirs } = mergeWithMemory(opened);
  return keep(data, rowVersion, addsToTheirs);
};

interface StoredContacts {
  encryptedContacts: string | null;
  rowVersion: string;
}

const fetchContacts =
  (session: number): ThunkResult<Promise<StoredContacts>> =>
  async (dispatch) => {
    const keys = await dispatch(
      api.endpoints.accountKeys.initiate(undefined, { subscribe: false, forceRefetch: true }),
    ).unwrap();
    assertSession(session);
    if (
      normalizeGuid(keys.userId) !== keyRing.userId ||
      keys.accountKeyVersion !== keyRing.accountKeyVersion
    )
      throw new ContactsError('keysChanged');
    return keys;
  };

export const loadContactsData = (): ThunkResult<Promise<ContactsData>> => (dispatch) => {
  const snapshot = contactsStore.getSnapshot();
  if (snapshot.status === 'ready') return Promise.resolve(snapshot);
  if (contactsStore.loading) return contactsStore.loading;

  if (!keyRing.isUnlocked()) return Promise.reject(new ContactsError('locked'));
  const session = contactsStore.session;
  const load = (async () => {
    contactsStore.setStatus('loading');
    try {
      const expected = expectedContactsVersion();
      const { encryptedContacts, rowVersion } = await dispatch(fetchContacts(session));
      return adopt(openContacts(encryptedContacts, expected), rowVersion);
    } catch (error) {
      if (contactsStore.session === session) contactsStore.setFailed(contactsProblemOf(error));
      throw error;
    }
  })();
  contactsStore.loading = load;
  return load;
};

export const loadContacts = (): ThunkResult<Promise<Contacts>> => async (dispatch) =>
  (await dispatch(loadContactsData())).contacts;

export interface ContactsDraft {
  contacts: Map<string, PinnedContact>;
  vaults: Map<string, KnownVault>;
  items: Map<string, SeenItem>;
  plans: Map<string, InvitationPlan>;
}

const withRemovals = (before: ContactsData, draft: ContactsDraft): ContactsData => {
  const now = new Date().toISOString();
  const removed = [...before.contacts.keys()].filter((userId) => !draft.contacts.has(userId));
  return {
    contacts: settleEmails(draft.contacts),
    vaults: draft.vaults,
    items: draft.items,
    plans: latestPlans(draft.plans),
    forgotten: latestForgotten(before.forgotten, new Map(removed.map((userId) => [userId, now]))),
    version: before.version,
  };
};

const save =
  (
    data: ContactsData,
    session: number,
    expectedRowVersion = contactsStore.rowVersion ?? '',
  ): ThunkResult<Promise<ContactsData>> =>
  async (dispatch) => {
    const next = { ...data, version: data.version + 1 };
    const saved = await dispatch(
      api.endpoints.updateContacts.initiate({
        encryptedContacts: encryptContactsData(next),
        expectedRowVersion,
      }),
    ).unwrap();
    assertSession(session);
    return keep(next, saved.rowVersion);
  };

export const updateContactsData =
  (change: (draft: ContactsDraft) => boolean | void): ThunkResult<Promise<ContactsData>> =>
  (dispatch) =>
    contactsStore.enqueueSave(async () => {
      const session = contactsStore.session;
      let current = await dispatch(loadContactsData());
      for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt++) {
        assertSession(session);
        const draft = {
          contacts: new Map(current.contacts),
          vaults: new Map(current.vaults),
          items: new Map(current.items),
          plans: new Map(current.plans),
        };
        const changed = change(draft) !== false;
        if (!changed && !contactsStore.unsaved) return current;
        const expected = expectedContactsVersion();
        try {
          return await dispatch(save(changed ? withRemovals(current, draft) : current, session));
        } catch (error) {
          const conflict = contactsConflict(error);
          if (!conflict) throw error;
          assertSession(session);
          try {
            const theirs = openContacts(conflict.encryptedContacts, expected);
            current = adopt(theirs, conflict.rowVersion);
          } catch (refused) {
            contactsStore.setFailed(contactsProblemOf(refused));
            throw refused;
          }
        }
      }
      throw new ContactsError('conflict');
    });

export const repairContacts = (): ThunkResult<Promise<ContactsData>> => (dispatch) =>
  contactsStore.enqueueSave(async () => {
    if (!keyRing.isUnlocked()) throw new ContactsError('locked');
    const session = contactsStore.session;
    const { encryptedContacts, rowVersion } = await dispatch(fetchContacts(session));
    let left = NO_CONTACTS;
    try {
      left = decryptContactsData(encryptedContacts);
    } catch {}
    const { data } = mergeWithMemory(left);
    const version = Math.max(expectedContactsVersion(), data.version);
    return dispatch(save({ ...data, version }, session, rowVersion));
  });

export const updateContacts =
  (change: (draft: Map<string, PinnedContact>) => void): ThunkResult<Promise<Contacts>> =>
  async (dispatch) =>
    (await dispatch(updateContactsData((draft) => change(draft.contacts)))).contacts;
