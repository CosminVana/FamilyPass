import { useMemo, useSyncExternalStore } from 'react';

import { contactsStore } from '~/hooks/useContacts/contactsStore';
import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useGrantOutcomes } from '~/hooks/useVaultMembers/grantOutcomes';
import { grantProblem } from '~/hooks/useVaultMembers/grantProblem';
import { useVaultsQuery, type VaultResponse } from '~/store';

import { summarizeVault, type VaultSummary } from './common';
import { rememberKnownVersions } from './integrity';

export interface VaultSummaries {
  vaults: VaultSummary[];
  blocked: VaultSummary[];
  usable: VaultResponse[];
  invitations: VaultResponse[];
  isLoading: boolean;
  isError: boolean;
}

export function useVaultSummaries(): VaultSummaries {
  const unlocked = useKeyRingUnlocked();
  const { data, isLoading, isError } = useVaultsQuery();
  const outcomes = useGrantOutcomes();
  const known = useSyncExternalStore(
    contactsStore.subscribe,
    () => contactsStore.getSnapshot().vaults,
  );

  const checked = useMemo(() => {
    if (unlocked) rememberKnownVersions(known);
    const active =
      unlocked && data ? data.filter((vault) => vault.membership.status === 'Active') : [];
    const all = active.map((vault) => {
      const summary = summarizeVault(vault);
      return summary.problem === 'checkingKey'
        ? { ...summary, problem: grantProblem(vault, outcomes) }
        : summary;
    });
    const okIds = new Set(all.filter((summary) => !summary.problem).map((summary) => summary.id));
    return {
      invitations:
        unlocked && data
          ? data.filter(
              (vault) => vault.membership.status !== 'Active' && vault.type !== 'Personal',
            )
          : [],
      vaults: all.filter((summary) => !summary.problem),
      blocked: all.filter((summary) => !!summary.problem),
      usable: active.filter((vault) => okIds.has(vault.id)),
    };
  }, [unlocked, data, outcomes, known]);

  return { ...checked, isLoading, isError };
}
