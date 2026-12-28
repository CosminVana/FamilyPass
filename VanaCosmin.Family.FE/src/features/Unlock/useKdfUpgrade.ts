import { keyRing } from '~/crypto';
import { type AccountKeysResponse, useUpgradeKdfMutation } from '~/store';

import { buildMasterPasswordWrap, needsKdfUpgrade } from './masterPasswordWrap';

export type KdfUpgradeOutcome = 'notNeeded' | 'upgraded' | 'failed';

export const useKdfUpgrade = () => {
  const [upgrade] = useUpgradeKdfMutation();

  return async (masterPassword: string, keys: AccountKeysResponse): Promise<KdfUpgradeOutcome> => {
    if (!needsKdfUpgrade(keys)) return 'notNeeded';
    try {
      if (!keyRing.isUnlocked() || keyRing.accountKeyVersion !== keys.accountKeyVersion)
        return 'failed';
      const wrap = await buildMasterPasswordWrap(masterPassword, keys.masterPasswordVersion);
      await upgrade(wrap).unwrap();
      return 'upgraded';
    } catch {
      return 'failed';
    }
  };
};
