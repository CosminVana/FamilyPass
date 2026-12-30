import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useVaultSummaries, type VaultSummary } from '~/hooks/useVaultSummaries';
import { type ItemResponse, useAllItemsQuery, useVaultsQuery } from '~/store';

import { type DecryptedItem, decryptItems } from './itemCrypto';
import { isBehind, keyVersionsOf, rebindEntry } from './rebind';
import { useSeenRevisions } from './useSeenRevisions';
import { useVaultDataStore } from './useVaultDataStore';

export interface AllDecryptedItems {
  items: DecryptedItem[];
  vaults: VaultSummary[];
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  failedVaultIds: string[];
  refetch: () => void;
}

const STORE_KEY = 'all/items';
const TRASH_STORE_KEY = 'all/trash';

export function useAllDecryptedItems({ deleted = false } = {}): AllDecryptedItems {
  const store = useVaultDataStore();
  const unlocked = useKeyRingUnlocked();
  const vaultsQuery = useVaultsQuery();
  const { vaults: summaries, usable: active } = useVaultSummaries();
  const vaultIds = useMemo(() => active.map((vault) => vault.id), [active]);
  const keyVersions = useMemo(() => keyVersionsOf(active), [active]);
  const hasVaults = vaultIds.length > 0;

  const itemsQuery = useAllItemsQuery({ vaultIds, deleted }, { skip: !hasVaults });
  const source: ItemResponse[] | undefined = itemsQuery.data?.items;

  const storeKey = deleted ? TRASH_STORE_KEY : STORE_KEY;
  const entry = useSyncExternalStore(store.subscribe, () => store.get(storeKey));
  const current = useMemo(
    () => rebindEntry(entry, source, keyVersions),
    [entry, source, keyVersions],
  );
  useEffect(() => {
    if (!unlocked || !source) return;

    const previous = store.get(storeKey);
    const rebound =
      previous && previous.source !== source
        ? rebindEntry(previous, source, keyVersions)
        : undefined;
    if (rebound) {
      store.set(storeKey, rebound);
      return;
    }

    let cancelled = false;
    void Promise.all(
      active.map((vault) =>
        decryptItems(
          vault,
          source.filter((item) => item.vaultId === vault.id),
        ),
      ),
    ).then((decrypted) => {
      if (!cancelled) store.set(storeKey, { source, keyVersions, items: decrypted.flat() });
    });
    return () => {
      cancelled = true;
    };
  }, [unlocked, active, keyVersions, source, store, storeKey]);

  const items = useSeenRevisions(current?.items, {
    remember: !deleted,
    refetch: itemsQuery.refetch,
  });

  const isCatchingUp =
    !!source && (itemsQuery.isFetching || vaultsQuery.isFetching) && isBehind(source, keyVersions);
  const isFresh = !!current && !isCatchingUp;

  return {
    items: hasVaults && items ? items : [],
    vaults: summaries,
    isLoading:
      vaultsQuery.isLoading || (hasVaults && (itemsQuery.isLoading || (!!source && !isFresh))),
    isFetching: hasVaults && itemsQuery.isFetching,
    isError: vaultsQuery.isError || (hasVaults && itemsQuery.isError),
    failedVaultIds: itemsQuery.data?.failedVaultIds ?? [],
    refetch: () => {
      if (vaultsQuery.isError) void vaultsQuery.refetch();
      if (hasVaults) void itemsQuery.refetch();
    },
  };
}
