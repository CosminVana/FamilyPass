import type { AccountDeletionBlockersResponse, DeletionMembershipResponse } from '~/store';

export type MembershipAction = 'leave' | 'decline' | 'handOver' | 'wait';

export type DeletionEntry =
  | { kind: 'ownedVault'; vaultId: string; name: string | undefined }
  | {
      kind: 'membership';
      vaultId: string;
      name: string | undefined;
      vaultType: DeletionMembershipResponse['vaultType'];
      action: MembershipAction;
    }
  | { kind: 'family'; familyId: string; name: string; action: 'transfer' | 'delete' };

export type DeletionStepKey = 'sharedVaults' | 'otherVaults' | 'families' | 'myVault';

export type DeletionStep = { key: DeletionStepKey; done: boolean; entries: DeletionEntry[] };

export function membershipAction(membership: DeletionMembershipResponse): MembershipAction {
  if (membership.expired) return 'wait';
  if (membership.status === 'Invited') return 'decline';
  if (membership.lastManager) return 'handOver';
  return 'leave';
}

export function deletionSteps(
  blockers: AccountDeletionBlockersResponse,
  nameOf: (vaultId: string) => string | undefined,
): DeletionStep[] {
  return [
    {
      key: 'sharedVaults',
      done: blockers.ownedVaultIds.length === 0,
      entries: blockers.ownedVaultIds.map((vaultId) => ({
        kind: 'ownedVault',
        vaultId,
        name: nameOf(vaultId),
      })),
    },
    {
      key: 'otherVaults',
      done: blockers.memberships.length === 0,
      entries: blockers.memberships.map((membership) => ({
        kind: 'membership',
        vaultId: membership.vaultId,
        name: nameOf(membership.vaultId),
        vaultType: membership.vaultType,
        action: membershipAction(membership),
      })),
    },
    {
      key: 'families',
      done: blockers.ownedFamilies.length === 0,
      entries: blockers.ownedFamilies.map((family) => ({
        kind: 'family',
        familyId: family.familyId,
        name: family.name,
        action: family.otherMemberCount === 0 && family.vaultCount === 0 ? 'delete' : 'transfer',
      })),
    },
    { key: 'myVault', done: blockers.personalVaultId === null, entries: [] },
  ];
}

export const readyToConfirm = (blockers: AccountDeletionBlockersResponse) =>
  blockers.ownedVaultIds.length === 0 &&
  blockers.memberships.length === 0 &&
  blockers.ownedFamilies.length === 0;

export const emailMatches = (typed: string, email: string | undefined) =>
  !!email && typed.trim().toLowerCase() === email.trim().toLowerCase();

export const canDeleteAccount = (input: {
  blockers: AccountDeletionBlockersResponse | undefined;
  typedEmail: string;
  email: string | undefined;
  acknowledged: boolean;
}) =>
  !!input.blockers &&
  readyToConfirm(input.blockers) &&
  emailMatches(input.typedEmail, input.email) &&
  input.acknowledged;
