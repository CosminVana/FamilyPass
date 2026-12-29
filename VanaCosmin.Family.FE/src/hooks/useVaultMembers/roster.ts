import { aadVaultRoster, keyRing, normalizeGuid, toBase64, type VaultRoster } from '~/crypto';
import type { RemovedMember, RosterMember } from '~/hooks/useVaultSummaries';
import type { VaultPermissionName, VaultRosterInput } from '~/store';

export interface RosterTarget {
  id: string;
  currentKeyVersion: number;
  rosterVersion: number;
  roster: readonly RosterMember[];
  removed: readonly RemovedMember[];
}

export const MAX_REMOVED_MEMBERS = 200;

export const toRosterPermission = (permission: VaultPermissionName): RosterMember['permission'] =>
  permission.toLowerCase() as RosterMember['permission'];

const sameUser = (a: string, b: string) => normalizeGuid(a) === normalizeGuid(b);

export function withMember(roster: readonly RosterMember[], entry: RosterMember): RosterMember[] {
  const userId = normalizeGuid(entry.userId);
  return [...roster.filter((member) => !sameUser(member.userId, userId)), { ...entry, userId }];
}

export const withoutMember = (roster: readonly RosterMember[], userId: string): RosterMember[] =>
  roster.filter((member) => !sameUser(member.userId, userId));

export const withoutRemoved = (
  removed: readonly RemovedMember[],
  userId: string,
): RemovedMember[] => removed.filter((entry) => !sameUser(entry.userId, userId));

export const withRemoved = (
  removed: readonly RemovedMember[],
  userId: string,
  keyVersion: number,
): RemovedMember[] =>
  [...withoutRemoved(removed, userId), { userId: normalizeGuid(userId), keyVersion }].slice(
    -MAX_REMOVED_MEMBERS,
  );

export const rosterDocument = (
  members: readonly RosterMember[],
  removed: readonly RemovedMember[],
): VaultRoster => ({
  members: [...members],
  ...(removed.length > 0 ? { removed: [...removed] } : {}),
});

export function encryptNextRoster(
  target: Pick<RosterTarget, 'id' | 'currentKeyVersion' | 'rosterVersion'>,
  members: readonly RosterMember[],
  removed: readonly RemovedMember[],
): VaultRosterInput {
  const rosterVersion = target.rosterVersion + 1;
  return {
    encryptedRoster: toBase64(
      keyRing.encryptJsonWithVaultKey(
        target.id,
        target.currentKeyVersion,
        rosterDocument(members, removed),
        aadVaultRoster(target.id, target.currentKeyVersion, rosterVersion),
      ),
    ),
    rosterVersion,
  };
}
