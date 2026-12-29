import { normalizeGuid } from '~/crypto';
import { loadContactsData, normalizeEmail, updateContactsData } from '~/hooks/useContacts';
import type { FamilyInvitationResponse, PlannedVault, ThunkResult } from '~/store';

import { invitationPlan } from './invitations';

export const saveInvitationPlan =
  (
    invitationId: string,
    email: string,
    vaults: readonly PlannedVault[],
  ): ThunkResult<Promise<unknown>> =>
  (dispatch) =>
    dispatch(
      updateContactsData((draft) => {
        draft.plans.set(
          normalizeGuid(invitationId),
          invitationPlan(email, vaults, new Date().toISOString()),
        );
      }),
    );

export const copyInvitationPlan =
  (
    from: Pick<FamilyInvitationResponse, 'id' | 'email'>,
    toInvitationId: string,
  ): ThunkResult<Promise<unknown>> =>
  async (dispatch) => {
    const plan = (await dispatch(loadContactsData())).plans.get(normalizeGuid(from.id));
    if (!plan || normalizeEmail(plan.email) !== normalizeEmail(from.email)) return;
    await dispatch(
      saveInvitationPlan(
        toInvitationId,
        plan.email,
        Object.entries(plan.vaults).map(([vaultId, permission]) => ({ vaultId, permission })),
      ),
    );
  };

export const dismissInvitationPlans =
  (invitationIds: readonly string[], email: string): ThunkResult<Promise<unknown>> =>
  (dispatch) =>
    dispatch(
      updateContactsData((draft) => {
        const savedAt = new Date().toISOString();
        for (const id of invitationIds)
          draft.plans.set(normalizeGuid(id), invitationPlan(email, [], savedAt));
      }),
    );
