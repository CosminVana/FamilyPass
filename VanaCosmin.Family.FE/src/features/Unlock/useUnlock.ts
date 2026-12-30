import { useLazyAccountKeysQuery, useLazyVaultsQuery, watchSession } from '~/store';

import { unlockAccount, type UnlockOutcome } from './unlockAccount';
import { useKdfUpgrade } from './useKdfUpgrade';

export type { UnlockOutcome } from './unlockAccount';

export const useUnlock = () => {
  const [loadKeys] = useLazyAccountKeysQuery();
  const [loadVaults] = useLazyVaultsQuery();
  const upgradeKdf = useKdfUpgrade();

  return async (masterPassword: string): Promise<UnlockOutcome> => {
    const isStillSignedIn = watchSession();
    let keys, vaults;
    try {
      [keys, vaults] = await Promise.all([loadKeys().unwrap(), loadVaults().unwrap()]);
    } catch {
      return { status: 'failed' };
    }

    const outcome = await unlockAccount(masterPassword, keys, vaults, isStillSignedIn);
    if (outcome.status === 'unlocked') void upgradeKdf(masterPassword, keys);
    return outcome;
  };
};
