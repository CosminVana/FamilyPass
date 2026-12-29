import type { RosterHistory } from '~/crypto';
import { isCompared, type ResolvedPerson } from '~/hooks/useContacts';
import type { RosterMember } from '~/hooks/useVaultSummaries';
import type { InviteVaultMemberInput, VaultPermissionName, VaultResponse } from '~/store';

import {
  encryptNextRoster,
  type RosterTarget,
  toRosterPermission,
  withMember,
  withoutRemoved,
} from './roster';

export const ACCESS_ENDS = ['never', 'day', 'week', 'month', 'custom'] as const;
export type AccessEnd = (typeof ACCESS_ENDS)[number];

const DAYS: Record<Exclude<AccessEnd, 'never' | 'custom'>, number> = { day: 1, week: 7, month: 30 };

export function accessEndDate(end: AccessEnd, now: Date, customDate?: Date | null): string | null {
  if (end === 'never') return null;
  if (end === 'custom') {
    if (!customDate || Number.isNaN(customDate.getTime())) return null;
    const endOfDay = new Date(customDate);
    endOfDay.setHours(23, 59, 59, 0);
    return endOfDay.toISOString();
  }
  return new Date(now.getTime() + DAYS[end] * 24 * 60 * 60 * 1000).toISOString();
}

export type InviteTarget = RosterTarget & { type: VaultResponse['type'] };

export function buildInvite(
  target: InviteTarget,
  person: Pick<ResolvedPerson, 'userId' | 'fingerprint' | 'state'>,
  permission: VaultPermissionName,
  expiresAt: string | null,
): { request: InviteVaultMemberInput; roster: RosterMember[]; history: RosterHistory } {
  if (target.type === 'Personal') throw new Error('A personal vault is never shared.');
  if (!isCompared(person.state)) throw new Error('Compare fingerprints before sharing.');
  const roster = withMember(target.roster, {
    userId: person.userId,
    permission: toRosterPermission(permission),
    fingerprint: person.fingerprint,
    ...(expiresAt ? { expiresAt } : {}),
  });
  const { input, history } = encryptNextRoster(
    target,
    roster,
    withoutRemoved(target.removed, person.userId),
  );
  return {
    roster,
    history,
    request: {
      vaultId: target.id,
      userId: person.userId,
      permission,
      expiresAt,
      ...input,
    },
  };
}
