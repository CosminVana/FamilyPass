import type { FamilyInvitationResponse, FamilyMemberResponse, FamilyRoleName } from '~/store';

import { memberName } from './members';

export type FamilyCandidate = { userId: string; name: string; email: string };

const same = (a: string, b: string | undefined) => !!b && a.toLowerCase() === b.toLowerCase();

export function familyCandidates(
  familyMembers: readonly FamilyMemberResponse[],
  vaultMemberIds: readonly string[],
  viewerId: string | undefined,
): FamilyCandidate[] {
  return familyMembers
    .filter(
      (member) =>
        !same(member.userId, viewerId) && !vaultMemberIds.some((id) => same(member.userId, id)),
    )
    .map((member) => ({
      userId: member.userId,
      name: memberName(member),
      email: member.email ?? '',
    }))
    .toSorted((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

export const waitingInvitees = (invitations: readonly FamilyInvitationResponse[]) =>
  invitations.filter((invitation) => !invitation.expired).map((invitation) => invitation.email);

export const canCreateFamilyVault = (role: FamilyRoleName | undefined) =>
  role === 'Owner' || role === 'Admin';
