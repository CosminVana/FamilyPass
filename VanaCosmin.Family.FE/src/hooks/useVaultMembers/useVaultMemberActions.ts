import { useCallback } from 'react';

import { keyRing } from '~/crypto';
import type { ResolvedPerson } from '~/hooks/useContacts';
import type { RosterMember } from '~/hooks/useVaultSummaries';
import {
  LOCKED_ERROR,
  useAcceptVaultInvitationMutation,
  useAppDispatch,
  useInviteVaultMemberMutation,
  useLeaveVaultMutation,
  useRemoveVaultMemberMutation,
  useUpdateVaultMemberMutation,
  type VaultPermissionName,
} from '~/store';

import { buildAccessChange } from './access';
import { buildInvite, type InviteTarget } from './invite';
import { forgetKnownVault } from './knownVaults';
import { encryptNextRoster, type RosterTarget, withoutMember } from './roster';

export type MemberActionResult =
  | 'done'
  | 'locked'
  | 'forbidden'
  | 'conflict'
  | 'invalid'
  | 'failed';

const status = (error: unknown) =>
  error && typeof error === 'object' && 'status' in error ? error.status : undefined;

export function classifyMemberError(error: unknown): Exclude<MemberActionResult, 'done'> {
  if (!keyRing.isUnlocked()) return 'locked';
  if (error && typeof error === 'object' && 'error' in error && error.error === LOCKED_ERROR)
    return 'locked';
  const code = status(error);
  if (code === 403 || code === 404) return 'forbidden';
  if (code === 409) return 'conflict';
  if (code === 400) return 'invalid';
  return 'failed';
}

export function useVaultMemberActions() {
  const dispatch = useAppDispatch();
  const [inviteMember] = useInviteVaultMemberMutation();
  const [removeMemberMutation] = useRemoveVaultMemberMutation();
  const [acceptInvitation] = useAcceptVaultInvitationMutation();
  const [leave] = useLeaveVaultMutation();
  const [updateMember] = useUpdateVaultMemberMutation();

  const invite = useCallback(
    async (
      target: InviteTarget,
      person: Pick<ResolvedPerson, 'userId' | 'fingerprint'>,
      permission: VaultPermissionName,
      expiresAt: string | null,
    ): Promise<
      { result: 'done'; roster: RosterMember[] } | { result: Exclude<MemberActionResult, 'done'> }
    > => {
      try {
        const built = buildInvite(target, person, permission, expiresAt);
        await inviteMember(built.request).unwrap();
        return { result: 'done', roster: built.roster };
      } catch (error) {
        return { result: classifyMemberError(error) };
      }
    },
    [inviteMember],
  );

  const cancelInvitation = useCallback(
    async (target: RosterTarget, userId: string): Promise<MemberActionResult> => {
      try {
        await removeMemberMutation({
          vaultId: target.id,
          userId,
          roster: encryptNextRoster(target, withoutMember(target.roster, userId)),
        }).unwrap();
        return 'done';
      } catch (error) {
        return classifyMemberError(error);
      }
    },
    [removeMemberMutation],
  );

  const changeAccess = useCallback(
    async (
      target: RosterTarget,
      userId: string,
      permission: VaultPermissionName,
      expiresAt: string | null,
    ): Promise<MemberActionResult> => {
      try {
        await updateMember(
          buildAccessChange(target, userId, permission, expiresAt).request,
        ).unwrap();
        return 'done';
      } catch (error) {
        return classifyMemberError(error);
      }
    },
    [updateMember],
  );

  const removeMember = useCallback(
    async (vaultId: string, userId: string): Promise<MemberActionResult> => {
      try {
        await removeMemberMutation({ vaultId, userId }).unwrap();
        return 'done';
      } catch (error) {
        return classifyMemberError(error);
      }
    },
    [removeMemberMutation],
  );

  const accept = useCallback(
    async (vaultId: string): Promise<MemberActionResult> => {
      try {
        await acceptInvitation(vaultId).unwrap();
        return 'done';
      } catch (error) {
        return classifyMemberError(error);
      }
    },
    [acceptInvitation],
  );

  const decline = useCallback(
    async (vaultId: string): Promise<MemberActionResult> => {
      try {
        await leave(vaultId).unwrap();
        dispatch(forgetKnownVault(vaultId)).catch(() => undefined);
        return 'done';
      } catch (error) {
        return classifyMemberError(error);
      }
    },
    [dispatch, leave],
  );

  return { invite, cancelInvitation, changeAccess, removeMember, accept, decline, leave: decline };
}
