import { normalizeGuid } from '~/crypto';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import type { VaultMemberResponse } from '~/store';

import { isEnduringManager } from './access';

export const isVaultOwner = (
  vault: Pick<VaultSummary, 'ownerUserId'> | undefined,
  userId: string | undefined,
) => !!vault?.ownerUserId && !!userId && normalizeGuid(vault.ownerUserId) === normalizeGuid(userId);

export function handOverCandidates<
  T extends Pick<VaultMemberResponse, 'userId' | 'permission' | 'status' | 'expiresAt'>,
>(vault: Pick<VaultSummary, 'ownerUserId' | 'roster'>, members: readonly T[]): T[] {
  const signed = new Set(
    vault.roster
      .filter((entry) => entry.permission === 'manage' && !entry.expiresAt)
      .map((entry) => normalizeGuid(entry.userId)),
  );
  return members.filter(
    (member) =>
      isEnduringManager(member) &&
      signed.has(normalizeGuid(member.userId)) &&
      !isVaultOwner(vault, member.userId),
  );
}
