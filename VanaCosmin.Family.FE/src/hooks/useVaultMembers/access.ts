import { normalizeGuid } from '~/crypto';
import type { RosterMember } from '~/hooks/useVaultSummaries';
import type { UpdateVaultMemberInput, VaultMemberResponse, VaultPermissionName } from '~/store';

import { encryptNextRoster, type RosterTarget, toRosterPermission } from './roster';

type Member = Pick<VaultMemberResponse, 'userId' | 'permission' | 'status' | 'expiresAt'>;

const isCurrent = (member: Member, now: Date) =>
  !member.expiresAt || new Date(member.expiresAt).getTime() > now.getTime();

export const isEnduringManager = (member: Member) =>
  member.permission === 'Manage' && member.status === 'Active' && !member.expiresAt;

export function needsSecondManager(
  members: readonly Member[],
  now: Date,
  keepOneManager = false,
): boolean {
  const current = members.filter((member) => isCurrent(member, now));
  return (keepOneManager || current.length > 1) && current.filter(isEnduringManager).length === 1;
}

export function secondManagerCandidate<T extends Member>(members: readonly T[], now: Date) {
  return members.find(
    (member) =>
      member.status === 'Active' &&
      member.permission !== 'Manage' &&
      !member.expiresAt &&
      isCurrent(member, now),
  );
}

export function isOnlyManager(members: readonly Member[], userId: string, now: Date) {
  const id = normalizeGuid(userId);
  const managers = members.filter((member) => isCurrent(member, now) && isEnduringManager(member));
  return managers.length === 1 && normalizeGuid(managers[0].userId) === id;
}

export type AccessChangeProblem = 'lastManager' | 'notInRoster';

export function accessChangeProblem(
  members: readonly Member[],
  roster: readonly RosterMember[],
  userId: string,
  permission: VaultPermissionName,
  expiresAt: string | null,
  now: Date,
  keepOneManager = false,
): AccessChangeProblem | undefined {
  const id = normalizeGuid(userId);
  if (!roster.some((entry) => normalizeGuid(entry.userId) === id)) return 'notInRoster';
  const member = members.find((other) => normalizeGuid(other.userId) === id);
  if (!member || !isEnduringManager(member) || (permission === 'Manage' && !expiresAt))
    return undefined;
  const others = members.filter(
    (other) => normalizeGuid(other.userId) !== id && isCurrent(other, now),
  );
  return (keepOneManager || others.length > 0) && !others.some(isEnduringManager)
    ? 'lastManager'
    : undefined;
}

export function buildAccessChange(
  target: RosterTarget,
  userId: string,
  permission: VaultPermissionName,
  expiresAt: string | null,
): { request: UpdateVaultMemberInput; roster: RosterMember[] } {
  const id = normalizeGuid(userId);
  const roster = target.roster.map(
    (entry): RosterMember =>
      normalizeGuid(entry.userId) === id
        ? {
            userId: entry.userId,
            permission: toRosterPermission(permission),
            fingerprint: entry.fingerprint,
            ...(expiresAt ? { expiresAt } : {}),
          }
        : entry,
  );
  return {
    roster,
    request: {
      vaultId: target.id,
      userId,
      permission,
      expiresAt,
      ...encryptNextRoster(target, roster, target.removed).input,
    },
  };
}
