import type { InvitationPlan } from '~/crypto';
import { type InvitationPlans, normalizeEmail } from '~/hooks/useContacts';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import type {
  PlannedVault,
  ReceivedFamilyInvitationResponse,
  SentFamilyInvitationResponse,
  VaultPermissionName,
} from '~/store';

import { vaultsOfFamily } from './common';

const EMAIL = /^[^\s@]+@[^\s@][^\s@.]*\.[^\s@]+$/;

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
  email: string;
  vault: VaultSummary;
  permission: VaultPermissionName;
}

export interface UnconfirmedPlan {
  userId: string;
  invitationId: string;
  familyId: string;
  email: string;
}

export interface PendingInvites {
  invites: PlannedInvite[];
  unconfirmed: UnconfirmedPlan[];
}

export const invitationPlan = (
  email: string,
  vaults: readonly PlannedVault[],
  savedAt: string,
): InvitationPlan => ({
  email: email.trim(),
  vaults: Object.fromEntries(
    vaults.map(({ vaultId, permission }) => [vaultId.toLowerCase(), permission]),
  ),
  savedAt,
});

export function pendingPlannedInvites(
  sent: readonly SentFamilyInvitationResponse[],
  vaults: readonly VaultSummary[],
  plans: InvitationPlans,
): PendingInvites {
  const byId = new Map(vaults.map((vault) => [vault.id.toLowerCase(), vault]));
  const pending: PendingInvites = { invites: [], unconfirmed: [] };
  for (const invitation of sent) {
    const userId = invitation.acceptedUserId.toLowerCase();
    const invitationId = invitation.id.toLowerCase();
    const plan = plans.get(invitationId);
    const served = new Map(
      invitation.plannedVaults.map((planned) => [
        planned.vaultId.toLowerCase(),
        planned.permission,
      ]),
    );
    const waiting = [...(plan ? Object.keys(plan.vaults) : served.keys())].flatMap((vaultId) => {
      const vault = byId.get(vaultId);
      return vault &&
        vault.type === 'Family' &&
        vault.ownerFamilyId?.toLowerCase() === invitation.familyId.toLowerCase() &&
        !vault.problem &&
        !vault.rotationPending &&
        vault.permission === 'Manage' &&
        !vault.roster.some((member) => member.userId.toLowerCase() === userId)
        ? [vault]
        : [];
    });
    const confirmed = waiting.flatMap((vault) => {
      const permission = plan?.vaults[vault.id.toLowerCase()];
      return plan && permission && served.get(vault.id.toLowerCase()) === permission
        ? [{ userId, email: plan.email, vault, permission }]
        : [];
    });
    pending.invites.push(...confirmed);
    if (confirmed.length < waiting.length)
      pending.unconfirmed.push({
        userId,
        invitationId,
        familyId: invitation.familyId,
        email: plan?.email ?? '',
      });
  }
  return pending;
}

export interface PlannedInviteGroup {
  userId: string;
  invites: PlannedInvite[];
  unconfirmed: UnconfirmedPlan[];
}

export function groupPlannedInvites({
  invites,
  unconfirmed,
}: PendingInvites): PlannedInviteGroup[] {
  const groups = new Map<string, PlannedInviteGroup>();
  const groupOf = (userId: string) => {
    const group = groups.get(userId) ?? { userId, invites: [], unconfirmed: [] };
    groups.set(userId, group);
    return group;
  };
  for (const invite of invites) {
    const group = groupOf(invite.userId);
    if (!group.invites.some(({ vault }) => vault.id === invite.vault.id))
      group.invites.push(invite);
  }
  for (const plan of unconfirmed) groupOf(plan.userId).unconfirmed.push(plan);
  return [...groups.values()];
}

export const invitesFor = (invites: readonly PlannedInvite[], email: string | null) =>
  invites.filter((invite) => {
    const planned = normalizeEmail(invite.email);
    return !!planned && planned === normalizeEmail(email);
  });
