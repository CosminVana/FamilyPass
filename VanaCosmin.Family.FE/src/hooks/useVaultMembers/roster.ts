import {
  aadVaultRoster,
  CryptoError,
  keyRing,
  managersOf,
  normalizeGuid,
  type RosterHistory,
  signRoster,
  toBase64,
} from '~/crypto';
import { ownFingerprint } from '~/hooks/useContacts';
import type { RemovedMember, RosterMember } from '~/hooks/useVaultSummaries';
import type { VaultPermissionName, VaultRosterInput } from '~/store';

export interface RosterTarget {
  id: string;
  currentKeyVersion: number;
  rosterVersion: number;
  roster: readonly RosterMember[];
  removed: readonly RemovedMember[];
  history: RosterHistory | undefined;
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

export const canSignRoster = (roster: readonly RosterMember[]) =>
  managersOf(roster)[normalizeGuid(keyRing.userId)] === ownFingerprint();

export function encryptNextRoster(
  target: Omit<RosterTarget, 'removed'>,
  members: readonly RosterMember[],
  removed: readonly RemovedMember[],
): { input: VaultRosterInput; history: RosterHistory } {
  if (!canSignRoster(target.roster))
    throw new CryptoError('Only a manager on the member list can sign it.');
  const { id: vaultId, currentKeyVersion: keyVersion } = target;
  const rosterVersion = target.rosterVersion + 1;
  const { document, history } = signRoster(
    { vaultId, keyVersion, rosterVersion },
    members,
    removed,
    keyRing,
    target.history,
  );
  return {
    history,
    input: {
      encryptedRoster: toBase64(
        keyRing.encryptJsonWithVaultKey(
          vaultId,
          keyVersion,
          document,
          aadVaultRoster(vaultId, keyVersion, rosterVersion),
        ),
      ),
      rosterVersion,
    },
  };
}
