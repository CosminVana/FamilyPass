import type { VaultSummary } from '~/hooks/useVaultSummaries';
import type { FamilyMemberResponse, FamilyRoleName } from '~/store';

import { memberName } from './members';

export const familySettingsView = (role: FamilyRoleName | undefined) => ({
  canRename: role === 'Owner' || role === 'Admin',
  canTransfer: role === 'Owner',
  canDelete: role === 'Owner',
  canLeave: !!role && role !== 'Owner',
});

export const transferCandidates = (members: readonly FamilyMemberResponse[], viewerId?: string) =>
  members
    .filter(
      (member) =>
        member.role !== 'Owner' && member.userId.toLowerCase() !== viewerId?.toLowerCase(),
    )
    .toSorted(
      (a, b) =>
        Number(b.role === 'Admin') - Number(a.role === 'Admin') ||
        memberName(a).localeCompare(memberName(b), undefined, { sensitivity: 'base' }),
    );

export type FamilySettingsOutcome =
  | { result: 'done' }
  | { result: 'blocked'; vaultIds: string[] }
  | { result: 'conflict' | 'forbidden' | 'invalid' | 'failed' };

const statusOf = (error: unknown) =>
  error && typeof error === 'object' && 'status' in error ? error.status : undefined;

export function settingsOutcome(error: unknown): FamilySettingsOutcome {
  const status = statusOf(error);
  if (status === 409) {
    const data = (error as { data?: { result?: { vaultIds?: unknown } } }).data;
    const vaultIds = data?.result?.vaultIds;
    return Array.isArray(vaultIds) && vaultIds.length > 0
      ? {
          result: 'blocked',
          vaultIds: vaultIds.filter((id): id is string => typeof id === 'string'),
        }
      : { result: 'conflict' };
  }
  if (status === 403 || status === 404) return { result: 'forbidden' };
  if (status === 400) return { result: 'invalid' };
  return { result: 'failed' };
}

export const blockingVaults = (vaultIds: readonly string[], vaults: readonly VaultSummary[]) =>
  vaultIds.map((id) => {
    const vault = vaults.find((candidate) => candidate.id.toLowerCase() === id.toLowerCase());
    return { id, name: vault?.name ?? undefined, known: !!vault };
  });

export const deleteConfirmed = (typed: string, familyName: string) =>
  typed.trim().localeCompare(familyName.trim(), undefined, { sensitivity: 'accent' }) === 0;
