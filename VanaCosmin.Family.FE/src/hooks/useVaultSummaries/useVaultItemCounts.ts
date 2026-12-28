import { useMemo } from 'react';

import { useAllItemsQuery } from '~/store';

import { useVaultSummaries } from './useVaultSummaries';

export function useVaultItemCounts(): ReadonlyMap<string, number> | undefined {
  const { usable } = useVaultSummaries();
  const vaultIds = useMemo(() => usable.map((vault) => vault.id), [usable]);
  const { data } = useAllItemsQuery({ vaultIds, deleted: false }, { skip: vaultIds.length === 0 });

  return useMemo(() => {
    if (vaultIds.length === 0) return new Map();
    if (!data) return undefined;
    const counts = new Map(vaultIds.map((id) => [id, 0]));
    data.items.forEach((item) => counts.set(item.vaultId, (counts.get(item.vaultId) ?? 0) + 1));
    return counts;
  }, [vaultIds, data]);
}
