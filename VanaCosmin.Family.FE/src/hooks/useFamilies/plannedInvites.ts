import {
  canShareWith,
  compareWithPin,
  loadContacts,
  pinOnFirstUse,
  type ResolvedPerson,
  updateContacts,
} from '~/hooks/useContacts';
import { buildInvite, classifyMemberError } from '~/hooks/useVaultMembers';
import { api, type ThunkResult } from '~/store';

import type { PlannedInvite } from './invitations';

export type PlannedInvitesResult = 'done' | 'blocked' | 'partly';

export const sendPlannedInvites =
  (
    person: ResolvedPerson,
    invites: readonly PlannedInvite[],
  ): ThunkResult<Promise<PlannedInvitesResult>> =>
  async (dispatch) => {
    if (person.isSelf || !canShareWith(person.state)) return 'blocked';
    const pins = await dispatch(
      person.state === 'new'
        ? updateContacts((draft) => pinOnFirstUse(draft, person))
        : loadContacts(),
    );
    if (!canShareWith(compareWithPin(pins.get(person.userId), person.fingerprint)))
      return 'blocked';

    let failed = 0;
    for (const { userId, vault, permission } of invites) {
      if (userId !== person.userId) {
        failed += 1;
        continue;
      }
      try {
        const { request } = buildInvite(vault, person, permission, null);
        await dispatch(api.endpoints.inviteVaultMember.initiate(request)).unwrap();
      } catch (error) {
        failed += 1;
        if (classifyMemberError(error) === 'locked') return 'partly';
      }
    }
    return failed > 0 ? 'partly' : 'done';
  };
