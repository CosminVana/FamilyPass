import { keyRing } from '~/crypto';
import { buildMasterPasswordWrap, opensAccount } from '~/features/Unlock';
import { useStepUp } from '~/hooks/useStepUp';
import { useChangeMasterPasswordMutation, useLazyAccountKeysQuery } from '~/store';

import { changeFailure, type ChangeMasterPasswordResult } from './common';

export const useChangeMasterPassword = () => {
  const [loadKeys] = useLazyAccountKeysQuery();
  const [change] = useChangeMasterPasswordMutation();
  const { requireStepUp } = useStepUp();

  return async (current: string, next: string): Promise<ChangeMasterPasswordResult> => {
    let keys;
    try {
      keys = await loadKeys().unwrap();
    } catch {
      return { status: 'failed' };
    }
    if (!keyRing.isUnlocked() || keys.accountKeyVersion !== keyRing.accountKeyVersion)
      return { status: 'conflict' };

    try {
      if (!(await opensAccount(current, keys))) return { status: 'wrongCurrent' };
    } catch {
      return { status: 'failed' };
    }

    if (!(await requireStepUp())) return { status: 'cancelled' };

    try {
      const wrap = await buildMasterPasswordWrap(next, keys.masterPasswordVersion);
      await change(wrap).unwrap();
      return { status: 'changed' };
    } catch (error) {
      return changeFailure(error);
    }
  };
};
