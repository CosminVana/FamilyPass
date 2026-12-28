import { useMemo } from 'react';

import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { useAllFoldersQuery, useVaultsQuery } from '~/store';

import { decryptFolder, type Folder } from './common';

export interface VaultFolders {
  folders: Folder[];
  isLoading: boolean;
  isError: boolean;
}

export function useFolders(vaultIds: string[]): VaultFolders {
  const unlocked = useKeyRingUnlocked();
  const vaultsQuery = useVaultsQuery();
  const skip = vaultIds.length === 0;
  const { currentData, isLoading, isFetching, isError } = useAllFoldersQuery(
    { vaultIds },
    { skip },
  );

  const folders = useMemo(() => {
    if (!unlocked || !currentData || !vaultsQuery.data) return [];
    const vaults = new Map(vaultsQuery.data.map((vault) => [vault.id, vault]));
    return currentData.flatMap((folder) => {
      const vault = vaults.get(folder.vaultId);
      return vault?.membership.status === 'Active' ? [decryptFolder(vault, folder)] : [];
    });
  }, [unlocked, currentData, vaultsQuery.data]);

  return {
    folders: skip ? [] : folders,
    isLoading: !skip && (isLoading || vaultsQuery.isLoading || (!currentData && isFetching)),
    isError: !skip && isError,
  };
}
