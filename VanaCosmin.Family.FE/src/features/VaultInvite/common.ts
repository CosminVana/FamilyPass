import { z } from 'zod';

import { normalizeGuid } from '~/crypto';
import { canShareWith, type ResolvedPerson } from '~/hooks/useContacts';
import type { VaultMemberResponse, VaultPermissionName } from '~/store';

export const PERMISSIONS: VaultPermissionName[] = ['View', 'Edit', 'Manage'];

export type InviteBlocker = 'self' | 'alreadyMember' | 'keyChanged' | 'rejected';

export function inviteBlocker(
  person: Pick<ResolvedPerson, 'userId' | 'state' | 'isSelf'>,
  members: readonly Pick<VaultMemberResponse, 'userId'>[],
): InviteBlocker | undefined {
  if (person.isSelf) return 'self';
  if (members.some((member) => normalizeGuid(member.userId) === normalizeGuid(person.userId)))
    return 'alreadyMember';
  if (canShareWith(person.state)) return undefined;
  return person.state === 'rejected' ? 'rejected' : 'keyChanged';
}

export const inviteEmailSchema = z.object({
  email: z.string().trim().min(1, 'inviteEmailRequired').email('inviteEmailInvalid'),
});
export type InviteEmailValues = z.infer<typeof inviteEmailSchema>;
