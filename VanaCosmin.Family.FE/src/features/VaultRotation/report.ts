import { keyRing, normalizeGuid } from '~/crypto';

import type { ReportItem } from './rotation';

export interface RemovalReport {
  name: string;
  items: ReportItem[];
}

const reports = new Map<string, RemovalReport>();
const keyOf = (vaultId: string, userId: string) =>
  `${normalizeGuid(vaultId)}/${normalizeGuid(userId)}`;

keyRing.onLocked(() => reports.clear());

export const saveRemovalReport = (vaultId: string, userId: string, report: RemovalReport) => {
  reports.set(keyOf(vaultId, userId), report);
};

export const getRemovalReport = (vaultId: string, userId: string) =>
  reports.get(keyOf(vaultId, userId));

export const clearRemovalReport = (vaultId: string, userId: string) => {
  reports.delete(keyOf(vaultId, userId));
};
