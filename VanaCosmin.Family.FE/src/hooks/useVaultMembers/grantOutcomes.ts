import { useSyncExternalStore } from 'react';

import { keyRing, normalizeGuid } from '~/crypto';

import type { GrantResult } from './grants';

export interface GrantOutcome {
  sealed: string | null;
  result: GrantResult;
}

export type GrantOutcomes = ReadonlyMap<string, GrantOutcome>;

let snapshot: GrantOutcomes = new Map();
const listeners = new Set<() => void>();

const replace = (next: GrantOutcomes) => {
  snapshot = next;
  listeners.forEach((listener) => listener());
};

export const grantOutcomes = {
  getSnapshot: () => snapshot,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  set: (vaultId: string, outcome: GrantOutcome) =>
    replace(new Map(snapshot).set(normalizeGuid(vaultId), outcome)),
  reset: () => {
    if (snapshot.size > 0) replace(new Map());
  },
};

keyRing.onLocked(grantOutcomes.reset);
keyRing.onUnlocked(grantOutcomes.reset);

export const useGrantOutcomes = (): GrantOutcomes =>
  useSyncExternalStore(grantOutcomes.subscribe, grantOutcomes.getSnapshot);
