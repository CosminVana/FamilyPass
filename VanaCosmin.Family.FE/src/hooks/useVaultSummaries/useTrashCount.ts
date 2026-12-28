import { useMemo } from 'react';

import { useAllItemsQuery } from '~/store';

import { useVaultSummaries } from './useVaultSummaries';

export function useTrashCount(): number | undefined {
  const { usable } = useVaultSummaries();
  const vaultIds = useMemo(() => usable.map((vault) => vault.id), [usable]);
  const { data } = useAllItemsQuery({ vaultIds, deleted: true }, { skip: vaultIds.length === 0 });
  return vaultIds.length === 0 ? 0 : data?.items.length;
}
