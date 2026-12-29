import type { ContactTrust, PinnedContact } from '~/crypto';
import type { Contacts } from '~/hooks/useContacts';
import type { AccountKeysResponse } from '~/store/api';

export interface PinnedRow {
  userId: string;
  label: string;
  fingerprint: string;
  trust: ContactTrust;
  since: string;
}

export function pinnedRows(contacts: Contacts): PinnedRow[] {
  const order: Record<ContactTrust, number> = { rejected: 0, verified: 1, tofu: 1 };
  return [...contacts.entries()]
    .map(([userId, pin]: [string, PinnedContact]) => ({
      userId,
      label: pin.email ?? pin.formerEmail ?? userId,
      fingerprint: pin.fingerprint,
      trust: pin.trust,
      since: pin.verifiedAt ?? pin.pinnedAt,
    }))
    .sort((a, b) => order[a.trust] - order[b.trust] || a.label.localeCompare(b.label));
}

export const removePin = (userId: string) => (draft: Map<string, PinnedContact>) => {
  draft.delete(userId);
};

export function keyDetails(
  keys: Pick<
    AccountKeysResponse,
    | 'accountKeyVersion'
    | 'accountKeyCreatedAt'
    | 'masterPasswordVersion'
    | 'kdfMemoryKiB'
    | 'kdfIterations'
  >,
) {
  return {
    accountKeyVersion: keys.accountKeyVersion,
    createdAt: keys.accountKeyCreatedAt,
    masterPasswordVersion: keys.masterPasswordVersion,
    memoryMiB: Math.round(keys.kdfMemoryKiB / 1024),
    iterations: keys.kdfIterations,
  };
}
