import { keyRing, normalizeGuid } from '~/crypto';

import { type ContactsData, NO_CONTACTS } from './contactsDocument';
import type { ContactsProblem } from './contactsError';

export type ContactsStatus = 'idle' | 'loading' | 'ready' | 'failed';

export interface ContactsSnapshot extends ContactsData {
  status: ContactsStatus;
  problem?: ContactsProblem;
}

const EMPTY: ContactsSnapshot = { status: 'idle', ...NO_CONTACTS };

let snapshot = EMPTY;
let rowVersion: string | undefined;
let unsaved = false;
let loading: Promise<ContactsData> | undefined;
let saving: Promise<unknown> = Promise.resolve();
let session = 0;
const keyChangedNoticesShown = new Set<string>();
const lookedUpEmails = new Map<string, string>();
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

export const contactsStore = {
  getSnapshot: () => snapshot,

  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  get session() {
    return session;
  },

  get rowVersion() {
    return rowVersion;
  },

  setStatus(status: ContactsStatus) {
    snapshot = { ...snapshot, status };
    emit();
  },

  setFailed(problem?: ContactsProblem) {
    loading = undefined;
    snapshot = { ...snapshot, status: 'failed', problem };
    emit();
  },

  setData(
    { contacts, vaults, items, forgotten, plans, version }: ContactsData,
    currentRowVersion: string,
    needsSaving = false,
  ) {
    rowVersion = currentRowVersion;
    unsaved = needsSaving;
    snapshot = { status: 'ready', contacts, vaults, items, forgotten, plans, version };
    emit();
  },

  get unsaved() {
    return unsaved;
  },

  get loading() {
    return loading;
  },
  set loading(promise: Promise<ContactsData> | undefined) {
    loading = promise;
  },

  enqueueSave<T>(save: () => Promise<T>): Promise<T> {
    const next = saving.then(save, save);
    saving = next.catch(() => undefined);
    return next;
  },

  rememberLookup(userId: string, email: string) {
    lookedUpEmails.set(normalizeGuid(userId), email);
  },
  lookedUpEmail: (userId: string) => lookedUpEmails.get(normalizeGuid(userId)),

  takeKeyChangedNotice(userId: string): boolean {
    const id = normalizeGuid(userId);
    if (keyChangedNoticesShown.has(id)) return false;
    keyChangedNoticesShown.add(id);
    return true;
  },

  reset() {
    session += 1;
    snapshot = EMPTY;
    rowVersion = undefined;
    unsaved = false;
    loading = undefined;
    saving = Promise.resolve();
    keyChangedNoticesShown.clear();
    lookedUpEmails.clear();
    emit();
  },
};

keyRing.onLocked(() => contactsStore.reset());
keyRing.onUnlocked(() => contactsStore.reset());
