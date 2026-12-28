import { aadVaultRoster, keyRing, normalizeGuid, toBase64, type VaultRoster } from '~/crypto';
import type { RosterMember } from '~/hooks/useVaultSummaries';
import type { VaultPermissionName, VaultRosterInput } from '~/store';

export interface RosterTarget {
  id: string;
  currentKeyVersion: number;
  rosterVersion: number;
  roster: readonly RosterMember[];
}

export const toRosterPermission = (permission: VaultPermissionName): RosterMember['permission'] =>
  permission.toLowerCase() as RosterMember['permission'];

const sameUser = (a: string, b: string) => normalizeGuid(a) === normalizeGuid(b);

export function withMember(roster: readonly RosterMember[], entry: RosterMember): RosterMember[] {
  const userId = normalizeGuid(entry.userId);
  return [...roster.filter((member) => !sameUser(member.userId, userId)), { ...entry, userId }];
}

export const withoutMember = (roster: readonly RosterMember[], userId: string): RosterMember[] =>
  roster.filter((member) => !sameUser(member.userId, userId));

export function encryptNextRoster(
  target: Pick<RosterTarget, 'id' | 'currentKeyVersion' | 'rosterVersion'>,
  members: readonly RosterMember[],
): VaultRosterInput {
  const rosterVersion = target.rosterVersion + 1;
  const roster: VaultRoster = { members: [...members] };
  return {
    encryptedRoster: toBase64(
      keyRing.encryptJsonWithVaultKey(
        target.id,
        target.currentKeyVersion,
        roster,
        aadVaultRoster(target.id, target.currentKeyVersion, rosterVersion),
      ),
    ),
    rosterVersion,
  };
}
