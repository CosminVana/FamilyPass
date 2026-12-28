import { opensAccount } from '~/features/Unlock';
import { reuseCandidates } from '~/security/passwordReuse';
import { commandErrors, useChangeLoginPasswordMutation, useLazyAccountKeysQuery } from '~/store';

import {
  CURRENT_PASSWORD_FIELD,
  LOCKED_OUT_ERROR,
  NEW_PASSWORD_FIELD,
} from './useChangeLoginPassword';

export type SettingsLoginPasswordResult =
  | { status: 'changed' }
  | { status: 'similarToMaster' }
  | { status: 'wrongCurrent' }
  | { status: 'rejected'; message: string }
  | { status: 'lockedOut' }
  | { status: 'tooManyRequests' }
  | { status: 'failed' };

const classify = (error: unknown): SettingsLoginPasswordResult => {
  const errors = commandErrors(error);
  if (errors?.[LOCKED_OUT_ERROR]) return { status: 'lockedOut' };
  if (errors?.[NEW_PASSWORD_FIELD]?.length)
    return { status: 'rejected', message: errors[NEW_PASSWORD_FIELD].join(' ') };
  if (errors?.[CURRENT_PASSWORD_FIELD]) return { status: 'wrongCurrent' };
  if (typeof error === 'object' && error && 'status' in error && error.status === 429)
    return { status: 'tooManyRequests' };
  return { status: 'failed' };
};

export const useSettingsLoginPassword = () => {
  const [changePassword] = useChangeLoginPasswordMutation();
  const [loadKeys] = useLazyAccountKeysQuery();

  return async (
    currentPassword: string,
    newPassword: string,
  ): Promise<SettingsLoginPasswordResult> => {
    try {
      const keys = await loadKeys().unwrap();
      for (const candidate of reuseCandidates(newPassword))
        if (await opensAccount(candidate, keys)) return { status: 'similarToMaster' };
    } catch {
      return { status: 'failed' };
    }

    const result = await changePassword({ currentPassword, newPassword });
    return result.error ? classify(result.error) : { status: 'changed' };
  };
};
