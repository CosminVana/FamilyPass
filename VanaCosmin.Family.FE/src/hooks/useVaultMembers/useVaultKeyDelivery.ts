import { useEffect, useSyncExternalStore } from 'react';

import { normalizeGuid } from '~/crypto';
import { contactsStore } from '~/hooks/useContacts';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { hasSealedGrant } from '~/hooks/useVaultSummaries';
import { useAppDispatch, useVaultsQuery } from '~/store';

import { checkGrant, deliverPendingKeys, needsRecheck } from './delivery';
import { useGrantOutcomes } from './grantOutcomes';
import { rememberKnownVaults } from './knownVaults';
import { countsDepartures, recordDepartures } from './removal';

const delivering = new Set<string>();

export function useVaultKeyDelivery() {
  const dispatch = useAppDispatch();
  const unlocked = useKeyRingUnlocked();
  const { data } = useVaultsQuery(undefined, { skip: !unlocked });
  const outcomes = useGrantOutcomes();
  const { contacts } = useSyncExternalStore(contactsStore.subscribe, contactsStore.getSnapshot);

  useEffect(() => {
    if (!unlocked || !data) return;
    for (const vault of data) {
      if (hasSealedGrant(vault)) {
        void dispatch(checkGrant(vault));
        continue;
      }
      if (
        vault.membership.permission !== 'Manage' ||
        vault.membership.status !== 'Active' ||
        delivering.has(vault.id)
      )
        continue;
      const departed = countsDepartures(vault);
      if (!departed && (vault.pendingKeyCount ?? 0) === 0) continue;
      delivering.add(vault.id);
      const work: Promise<unknown> = departed
        ? dispatch(recordDepartures(vault.id))
        : dispatch(deliverPendingKeys(vault));
      void work.catch(() => undefined).finally(() => delivering.delete(vault.id));
    }
  }, [dispatch, unlocked, data]);

  useEffect(() => {
    if (!unlocked || !data) return;
    for (const vault of data)
      if (needsRecheck(vault, outcomes.get(normalizeGuid(vault.id)), contacts))
        void dispatch(checkGrant(vault));
  }, [dispatch, unlocked, data, outcomes, contacts]);

  useEffect(() => {
    if (!unlocked || !data) return;
    dispatch(rememberKnownVaults(data)).catch(() => undefined);
  }, [dispatch, unlocked, data, outcomes]);
}
