import { keyRing, normalizeGuid } from '~/crypto';
import { missingFromServer, summarizeVault } from '~/hooks/useVaultSummaries';
import {
  api,
  type ThunkResult,
  type VaultMemberResponse,
  type VaultResponse,
  type VaultRosterInput,
} from '~/store';

import { classifyMemberError, type MemberActionResult } from './memberErrors';
import { encryptNextRoster, type RosterTarget, withoutMember, withRemoved } from './roster';

const MAX_ROSTER_ATTEMPTS = 3;

export const rosterAfterRemoval = (
  target: RosterTarget,
  userIds: readonly string[],
): VaultRosterInput =>
  encryptNextRoster(
    target,
    userIds.reduce((roster, userId) => withoutMember(roster, userId), [...target.roster]),
    userIds.reduce(
      (removed, userId) => withRemoved(removed, userId, target.currentKeyVersion),
      [...target.removed],
    ),
  ).input;

export const removeFromVault =
  (
    target: RosterTarget,
    member: Pick<VaultMemberResponse, 'userId' | 'status'>,
  ): ThunkResult<Promise<MemberActionResult>> =>
  async (dispatch) => {
    const send = async (roster?: VaultRosterInput): Promise<MemberActionResult> => {
      try {
        await dispatch(
          api.endpoints.removeVaultMember.initiate({
            vaultId: target.id,
            userId: member.userId,
            roster,
          }),
        ).unwrap();
        return 'done';
      } catch (error) {
        return classifyMemberError(error);
      }
    };

    let roster: VaultRosterInput;
    try {
      roster = rosterAfterRemoval(target, [member.userId]);
    } catch (error) {
      return classifyMemberError(error);
    }
    const result = await send(roster);
    return result === 'conflict' && member.status !== 'Invited' ? send() : result;
  };

export const canRecordDepartures = (vault: VaultResponse) =>
  vault.type !== 'Personal' &&
  vault.membership.permission === 'Manage' &&
  vault.membership.status === 'Active';

export function countsDepartures(vault: VaultResponse): boolean {
  if (!canRecordDepartures(vault)) return false;
  const summary = summarizeVault(vault);
  return !summary.problem && summary.roster.length > summary.memberCount;
}

export const recordDepartures =
  (vaultId: string, removed: readonly string[] = []): ThunkResult<Promise<MemberActionResult>> =>
  async (dispatch) => {
    const removedIds = new Set(removed.map(normalizeGuid));

    const attempt = async (): Promise<MemberActionResult> => {
      try {
        const vaults = await dispatch(
          api.endpoints.vaults.initiate(undefined, { subscribe: false, forceRefetch: true }),
        ).unwrap();
        const vault = vaults.find((v) => normalizeGuid(v.id) === normalizeGuid(vaultId));
        if (!vault || !canRecordDepartures(vault)) return 'forbidden';
        const summary = summarizeVault(vault);
        if (summary.problem) return 'failed';

        const members = await dispatch(
          api.endpoints.vaultMembers.initiate(vaultId, { subscribe: false, forceRefetch: true }),
        ).unwrap();
        const selfId = normalizeGuid(keyRing.userId);
        const missing = new Set(missingFromServer(summary.roster, members));
        const gone = summary.roster
          .filter((entry) => missing.has(entry) || removedIds.has(normalizeGuid(entry.userId)))
          .map((entry) => normalizeGuid(entry.userId))
          .filter((userId) => userId !== selfId);
        if (gone.length === 0) return 'done';

        await dispatch(
          api.endpoints.updateVaultRoster.initiate({
            vaultId,
            ...rosterAfterRemoval(summary, gone),
          }),
        ).unwrap();
        return 'done';
      } catch (error) {
        return classifyMemberError(error);
      }
    };

    let result = await attempt();
    for (let tries = 1; tries < MAX_ROSTER_ATTEMPTS && result === 'conflict'; tries++)
      result = await attempt();
    return result;
  };
