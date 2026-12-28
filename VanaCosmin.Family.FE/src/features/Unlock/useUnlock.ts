import { isPasswordReuse } from '~/security/passwordReuse';
import {
  forgetLoginPassword,
  getLoginPassword,
  holdPendingUnlock,
} from '~/security/sessionSecrets';
import { useLazyAccountKeysQuery, useLazyVaultsQuery } from '~/store';

import { prepareUnlock, UnlockError } from './prepareUnlock';
import { useKdfUpgrade } from './useKdfUpgrade';

export type UnlockOutcome =
  | { status: 'unlocked' }
  | { status: 'passwordReuse' }
  | { status: 'wrongPassword' }
  | { status: 'refused'; reason: 'kdfOutOfRange' | 'integrity' | 'personalVaultMissing' }
  | { status: 'failed' };

export const useUnlock = () => {
  const [loadKeys] = useLazyAccountKeysQuery();
  const [loadVaults] = useLazyVaultsQuery();
  const upgradeKdf = useKdfUpgrade();

  return async (masterPassword: string): Promise<UnlockOutcome> => {
    let keys, vaults;
    try {
      [keys, vaults] = await Promise.all([loadKeys().unwrap(), loadVaults().unwrap()]);
    } catch {
      return { status: 'failed' };
    }

    try {
      const prepared = await prepareUnlock(masterPassword, keys, vaults);

      const loginPassword = getLoginPassword();
      if (loginPassword && isPasswordReuse(masterPassword, loginPassword)) {
        holdPendingUnlock({
          ...prepared,
          conflictsWith: (candidate) => isPasswordReuse(masterPassword, candidate),
        });
        return { status: 'passwordReuse' };
      }

      forgetLoginPassword();
      prepared.commit();
      void upgradeKdf(masterPassword, keys);
      return { status: 'unlocked' };
    } catch (error) {
      if (!(error instanceof UnlockError)) return { status: 'failed' };
      return error.reason === 'wrongPassword'
        ? { status: 'wrongPassword' }
        : { status: 'refused', reason: error.reason };
    }
  };
};
