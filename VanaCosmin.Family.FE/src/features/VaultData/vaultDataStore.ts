import type { ItemResponse } from '~/store';

import type { DecryptedItem } from './itemCrypto';

export type KeyVersions = ReadonlyMap<string, number>;

export interface VaultDataEntry {
  source: ItemResponse[];
  keyVersions: KeyVersions;
  items: DecryptedItem[];
}

export class VaultDataStore {
  private entries = new Map<string, VaultDataEntry>();
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  get = (key: string): VaultDataEntry | undefined => this.entries.get(key);

  set(key: string, entry: VaultDataEntry) {
    this.entries.set(key, entry);
    this.emit();
  }

  clear() {
    if (this.entries.size === 0) return;
    this.entries.clear();
    this.emit();
  }

  private emit() {
    this.listeners.forEach((listener) => listener());
  }
}
