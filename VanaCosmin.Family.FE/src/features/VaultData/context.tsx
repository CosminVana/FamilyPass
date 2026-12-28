import { type ReactNode, useEffect, useState } from 'react';
import { Outlet } from 'react-router';

import { keyRing } from '~/crypto';

import { VaultDataContext } from './useVaultDataStore';
import { VaultDataStore } from './vaultDataStore';

export const VaultDataProvider = ({ children }: { children: ReactNode }) => {
  const [store] = useState(() => new VaultDataStore());

  useEffect(() => {
    const offLocked = keyRing.onLocked(() => store.clear());
    return () => {
      offLocked();
      store.clear();
    };
  }, [store]);

  return <VaultDataContext value={store}>{children}</VaultDataContext>;
};

export const VaultDataLayout = () => (
  <VaultDataProvider>
    <Outlet />
  </VaultDataProvider>
);
