import { keyRing, type KnownVault, normalizeGuid, type PinnedContact } from '~/crypto';
import { api, contactsConflict, type ThunkResult } from '~/store';

import {
  type Contacts,
  type ContactsData,
  decryptContactsData,
  encryptContactsData,
} from './contactsDocument';
import { contactsStore } from './contactsStore';

export class ContactsError extends Error {
  readonly reason: 'unreadable' | 'conflict' | 'locked';

  constructor(reason: 'unreadable' | 'conflict' | 'locked') {
    super(`Contacts ${reason}.`);
    this.name = 'ContactsError';
    this.reason = reason;
  }
}

const MAX_SAVE_ATTEMPTS = 3;

const assertSession = (session: number) => {
  if (contactsStore.session !== session) throw new ContactsError('locked');
};

export const loadContactsData = (): ThunkResult<Promise<ContactsData>> => (dispatch) => {
  const { status, contacts, vaults } = contactsStore.getSnapshot();
  if (status === 'ready') return Promise.resolve({ contacts, vaults });
  if (contactsStore.loading) return contactsStore.loading;

  if (!keyRing.isUnlocked()) return Promise.reject(new ContactsError('locked'));
  const session = contactsStore.session;
  const load = (async () => {
    contactsStore.setStatus('loading');
    try {
      const keys = await dispatch(
        api.endpoints.accountKeys.initiate(undefined, { subscribe: false, forceRefetch: true }),
      ).unwrap();
      assertSession(session);
      if (
        normalizeGuid(keys.userId) !== keyRing.userId ||
        keys.accountKeyVersion !== keyRing.accountKeyVersion
      )
        throw new ContactsError('unreadable');
      let loaded: ContactsData;
      try {
        loaded = decryptContactsData(keys.encryptedContacts);
      } catch {
        throw new ContactsError('unreadable');
      }
      contactsStore.setData(loaded, keys.rowVersion);
      return loaded;
    } catch (error) {
      if (contactsStore.session === session) {
        contactsStore.loading = undefined;
        contactsStore.setStatus('failed');
      }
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
}

export const updateContactsData =
  (change: (draft: ContactsDraft) => boolean | void): ThunkResult<Promise<ContactsData>> =>
  (dispatch) =>
    contactsStore.enqueueSave(async () => {
      const session = contactsStore.session;
      let current = await dispatch(loadContactsData());
      for (let attempt = 0; attempt < MAX_SAVE_ATTEMPTS; attempt++) {
        assertSession(session);
        const draft = { contacts: new Map(current.contacts), vaults: new Map(current.vaults) };
        if (change(draft) === false) return current;
        try {
          const saved = await dispatch(
            api.endpoints.updateContacts.initiate({
              encryptedContacts: encryptContactsData(draft),
              expectedRowVersion: contactsStore.rowVersion ?? '',
            }),
          ).unwrap();
          assertSession(session);
          contactsStore.setData(draft, saved.rowVersion);
          return draft;
        } catch (error) {
          const conflict = contactsConflict(error);
          if (!conflict) throw error;
          assertSession(session);
          try {
            current = decryptContactsData(conflict.encryptedContacts);
          } catch {
            contactsStore.setStatus('failed');
            throw new ContactsError('unreadable');
          }
          contactsStore.setData(current, conflict.rowVersion);
        }
      }
      throw new ContactsError('conflict');
    });

export const updateContacts =
  (change: (draft: Map<string, PinnedContact>) => void): ThunkResult<Promise<Contacts>> =>
  async (dispatch) =>
    (await dispatch(updateContactsData((draft) => change(draft.contacts)))).contacts;
