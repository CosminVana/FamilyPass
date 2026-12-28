import { useMemo } from 'react';

import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useVaultSummaries } from '~/hooks/useVaultSummaries';
import { useSentFamilyInvitationsQuery } from '~/store';

import { groupPlannedInvites, pendingPlannedInvites, type PlannedInviteGroup } from './invitations';

export function usePlannedInvites(): PlannedInviteGroup[] {
  const unlocked = useKeyRingUnlocked();
  const { data: sent } = useSentFamilyInvitationsQuery(undefined, { skip: !unlocked });
  const { vaults, isLoading } = useVaultSummaries();

  return useMemo(
    () =>
      unlocked && sent && !isLoading
        ? groupPlannedInvites(pendingPlannedInvites(sent, vaults))
        : [],
    [unlocked, sent, vaults, isLoading],
  );
}
