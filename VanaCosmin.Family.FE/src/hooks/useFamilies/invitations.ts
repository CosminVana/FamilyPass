import type { VaultSummary } from '~/hooks/useVaultSummaries';
import type {
  PlannedVault,
  ReceivedFamilyInvitationResponse,
  SentFamilyInvitationResponse,
  VaultPermissionName,
} from '~/store';

import { vaultsOfFamily } from './common';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function inviteEmailProblem(email: string): 'required' | 'invalid' | undefined {
  const trimmed = email.trim();
  if (!trimmed) return 'required';
  if (trimmed.length > 256 || !EMAIL.test(trimmed)) return 'invalid';
  return undefined;
}

export const plannableVaults = (vaults: readonly VaultSummary[], familyId: string) =>
  vaultsOfFamily(vaults, familyId).filter(
    (vault) => vault.permission === 'Manage' && !vault.problem && !vault.rotationPending,
  );

export const plannedVaults = (
  selection: ReadonlyMap<string, VaultPermissionName>,
): PlannedVault[] => [...selection].map(([vaultId, permission]) => ({ vaultId, permission }));

export type InvitationProblem = 'gone' | 'accepted' | 'mismatch' | 'unconfirmed';

export function invitationProblem(
  invitation: Pick<ReceivedFamilyInvitationResponse, 'state' | 'emailMatches' | 'emailConfirmed'>,
): InvitationProblem | undefined {
  if (invitation.state === 'Accepted') return 'accepted';
  if (invitation.state !== 'Pending') return 'gone';
  if (!invitation.emailMatches) return 'mismatch';
  if (!invitation.emailConfirmed) return 'unconfirmed';
  return undefined;
}

export function answerProblem(
  errors: Record<string, string[]> | undefined,
): InvitationProblem | 'member' | undefined {
  if (!errors) return undefined;
  if ('EmailMismatch' in errors) return 'mismatch';
  if ('EmailNotConfirmed' in errors) return 'unconfirmed';
  if ('InvitationGone' in errors) return 'gone';
  if ('AlreadyMember' in errors) return 'member';
  return undefined;
}

export interface PlannedInvite {
  userId: string;
  vault: VaultSummary;
  permission: VaultPermissionName;
}

export function pendingPlannedInvites(
  sent: readonly SentFamilyInvitationResponse[],
  vaults: readonly VaultSummary[],
): PlannedInvite[] {
  const byId = new Map(vaults.map((vault) => [vault.id.toLowerCase(), vault]));
  const invites: PlannedInvite[] = [];
  for (const invitation of sent) {
    const userId = invitation.acceptedUserId.toLowerCase();
    for (const planned of invitation.plannedVaults) {
      const vault = byId.get(planned.vaultId.toLowerCase());
      if (
        !vault ||
        vault.type !== 'Family' ||
        vault.ownerFamilyId?.toLowerCase() !== invitation.familyId.toLowerCase() ||
        vault.problem ||
        vault.rotationPending ||
        vault.permission !== 'Manage' ||
        vault.roster.some((member) => member.userId.toLowerCase() === userId)
      )
        continue;
      invites.push({ userId, vault, permission: planned.permission });
    }
  }
  return invites;
}

export interface PlannedInviteGroup {
  userId: string;
  invites: PlannedInvite[];
}

export function groupPlannedInvites(invites: readonly PlannedInvite[]): PlannedInviteGroup[] {
  const groups = new Map<string, PlannedInviteGroup>();
  for (const invite of invites) {
    const group = groups.get(invite.userId) ?? { userId: invite.userId, invites: [] };
    if (!group.invites.some(({ vault }) => vault.id === invite.vault.id))
      group.invites.push(invite);
    groups.set(invite.userId, group);
  }
  return [...groups.values()];
}
