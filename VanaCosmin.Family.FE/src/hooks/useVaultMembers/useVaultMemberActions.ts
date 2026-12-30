import { useCallback } from 'react';

import type { RosterHistory } from '~/crypto';
import { isStillCompared, type ResolvedPerson } from '~/hooks/useContacts';
import type { RosterMember } from '~/hooks/useVaultSummaries';
import {
  useAcceptVaultInvitationMutation,
  useAppDispatch,
  useInviteVaultMemberMutation,
  useLeaveVaultMutation,
  useUpdateVaultMemberMutation,
  type VaultMemberResponse,
  type VaultPermissionName,
} from '~/store';

import { buildAccessChange } from './access';
import { buildInvite, type InviteTarget } from './invite';
import { forgetKnownVault } from './knownVaults';
import { classifyMemberError, type MemberActionResult } from './memberErrors';
import { removeFromVault } from './removal';
import type { RosterTarget } from './roster';

export type InviteResult = MemberActionResult | 'notCompared';

export function useVaultMemberActions() {
  const dispatch = useAppDispatch();
  const [inviteMember] = useInviteVaultMemberMutation();
  const [acceptInvitation] = useAcceptVaultInvitationMutation();
  const [leave] = useLeaveVaultMutation();
  const [updateMember] = useUpdateVaultMemberMutation();

  const invite = useCallback(
    async (
      target: InviteTarget,
      person: ResolvedPerson,
      permission: VaultPermissionName,
      expiresAt: string | null,
    ): Promise<
      | { result: 'done'; roster: RosterMember[]; history: RosterHistory }
      | { result: Exclude<InviteResult, 'done'> }
    > => {
      try {
        if (!(await dispatch(isStillCompared(person)))) return { result: 'notCompared' };
        const built = buildInvite(target, person, permission, expiresAt);
        await inviteMember(built.request).unwrap();
        return { result: 'done', roster: built.roster, history: built.history };
      } catch (error) {
        return { result: classifyMemberError(error) };
      }
    },
    [dispatch, inviteMember],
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
    (
      target: RosterTarget,
      member: Pick<VaultMemberResponse, 'userId' | 'status'>,
    ): Promise<MemberActionResult> => dispatch(removeFromVault(target, member)),
    [dispatch],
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
        await leave({ vaultId }).unwrap();
        dispatch(forgetKnownVault(vaultId)).catch(() => undefined);
        return 'done';
      } catch (error) {
        return classifyMemberError(error);
      }
    },
    [dispatch, leave],
  );

  return { invite, changeAccess, removeMember, accept, decline, leave: decline };
}
