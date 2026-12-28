import { keyRing, normalizeGuid } from '~/crypto';

import type { ContactsData } from './contactsDocument';

export type ContactsStatus = 'idle' | 'loading' | 'ready' | 'failed';

export interface ContactsSnapshot extends ContactsData {
  status: ContactsStatus;
}

const EMPTY: ContactsSnapshot = { status: 'idle', contacts: new Map(), vaults: new Map() };

let snapshot = EMPTY;
let rowVersion: string | undefined;
let loading: Promise<ContactsData> | undefined;
let saving: Promise<unknown> = Promise.resolve();
let session = 0;
const keyChangedNoticesShown = new Set<string>();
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

  setData({ contacts, vaults }: ContactsData, version: string) {
    rowVersion = version;
    snapshot = { status: 'ready', contacts, vaults };
    emit();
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
    loading = undefined;
    saving = Promise.resolve();
    keyChangedNoticesShown.clear();
    emit();
  },
};

keyRing.onLocked(() => contactsStore.reset());
keyRing.onUnlocked(() => contactsStore.reset());
