import { useMemo } from 'react';

import { useContacts } from '~/hooks/useContacts';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useVaultSummaries } from '~/hooks/useVaultSummaries';
import { useSentFamilyInvitationsQuery } from '~/store';

import { groupPlannedInvites, pendingPlannedInvites, type PlannedInviteGroup } from './invitations';

export function usePlannedInvites(): PlannedInviteGroup[] {
  const unlocked = useKeyRingUnlocked();
  const { data: sent } = useSentFamilyInvitationsQuery(undefined, { skip: !unlocked });
  const { vaults, isLoading } = useVaultSummaries();
  const { plans, status } = useContacts();

  return useMemo(
    () =>
      unlocked && sent && !isLoading && status === 'ready'
        ? groupPlannedInvites(pendingPlannedInvites(sent, vaults, plans))
        : [],
    [unlocked, sent, vaults, isLoading, plans, status],
  );
}
