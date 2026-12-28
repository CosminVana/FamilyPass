import type { VaultSummary } from '~/hooks/useVaultSummaries';
import type { FamilyMemberResponse, FamilyRoleName } from '~/store';

import { plannableVaults } from './invitations';

export const memberName = (member: Pick<FamilyMemberResponse, 'displayName' | 'email'>) =>
  member.displayName?.trim() || member.email || '';

const isAdmin = (role: FamilyRoleName | undefined) => role === 'Owner' || role === 'Admin';

export const canChangeRole = (
  viewerRole: FamilyRoleName | undefined,
  member: FamilyMemberResponse,
) => isAdmin(viewerRole) && member.role !== 'Owner';

export const canRemoveMember = (
  viewerRole: FamilyRoleName | undefined,
  viewerId: string | undefined,
  member: FamilyMemberResponse,
) =>
  isAdmin(viewerRole) &&
  member.role !== 'Owner' &&
  member.userId.toLowerCase() !== viewerId?.toLowerCase();

export const vaultsToRotate = (vaultIds: readonly string[], vaults: readonly VaultSummary[]) => {
  const removedFrom = new Set(vaultIds.map((id) => id.toLowerCase()));
  return vaults.filter(
    (vault) =>
      removedFrom.has(vault.id.toLowerCase()) && vault.permission === 'Manage' && !vault.problem,
  );
};

export const addableVaults = (
  vaults: readonly VaultSummary[],
  familyId: string,
  member: Pick<FamilyMemberResponse, 'userId'>,
) =>
  plannableVaults(vaults, familyId).filter(
    (vault) =>
      !vault.roster.some((entry) => entry.userId.toLowerCase() === member.userId.toLowerCase()),
  );
