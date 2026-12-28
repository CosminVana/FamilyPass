import { createContext, use } from 'react';

import type { VaultDataStore } from './vaultDataStore';

export const VaultDataContext = createContext<VaultDataStore | undefined>(undefined);

export const useVaultDataStore = (): VaultDataStore => {
  const store = use(VaultDataContext);
  if (!store) throw new Error('useDecryptedItems must be used inside <VaultDataProvider>.');
  return store;
};
