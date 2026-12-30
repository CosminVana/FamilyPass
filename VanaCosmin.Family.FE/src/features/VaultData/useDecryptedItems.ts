import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useVaultSummaries } from '~/hooks/useVaultSummaries';
import { type ItemResponse, useItemsQuery, useVaultsQuery, type VaultResponse } from '~/store';

import { type DecryptedItem, decryptItems } from './itemCrypto';
import { isBehind, keyVersionsOf, rebindEntry } from './rebind';
import { useVaultDataStore } from './useVaultDataStore';

export interface DecryptedItems {
  items: DecryptedItem[];
  vault?: VaultResponse;
  isLoading: boolean;
  isError: boolean;
  notFound: boolean;
  refetch: () => void;
}

export function useDecryptedItems(vaultId: string, { deleted = false } = {}): DecryptedItems {
  const store = useVaultDataStore();
  const unlocked = useKeyRingUnlocked();
  const vaults = useVaultsQuery();
  const { usable } = useVaultSummaries();
  const vault = usable.find((v) => v.id === vaultId);
  const keyVersions = useMemo(() => keyVersionsOf(vault ? [vault] : []), [vault]);
  const items = useItemsQuery({ vaultId, deleted }, { skip: !vault });

  const key = `${vaultId}/${deleted ? 'trash' : 'items'}`;
  const entry = useSyncExternalStore(store.subscribe, () => store.get(key));

  const source: ItemResponse[] | undefined = items.data;
  const current = useMemo(
    () => rebindEntry(entry, source, keyVersions),
    [entry, source, keyVersions],
  );
  useEffect(() => {
    if (!unlocked || !vault || !source) return;

    const previous = store.get(key);
    const rebound =
      previous && previous.source !== source
        ? rebindEntry(previous, source, keyVersions)
        : undefined;
    if (rebound) {
      store.set(key, rebound);
      return;
    }

    let cancelled = false;
    void decryptItems(vault, source).then((decrypted) => {
      if (!cancelled) store.set(key, { source, keyVersions, items: decrypted });
    });
    return () => {
      cancelled = true;
    };
  }, [unlocked, vault, keyVersions, source, store, key]);

  const isCatchingUp =
    !!source && (items.isFetching || vaults.isFetching) && isBehind(source, keyVersions);
  const isFresh = !!current && !isCatchingUp;
  const vaultsLoaded = vaults.isSuccess;

  return {
    items: current ? current.items : [],
    vault,
    isLoading: vaults.isLoading || (!!vault && (items.isLoading || (!!source && !isFresh))),
    isError: vaults.isError || items.isError,
    notFound: vaultsLoaded && !vault,
    refetch: () => {
      void items.refetch();
    },
  };
}
