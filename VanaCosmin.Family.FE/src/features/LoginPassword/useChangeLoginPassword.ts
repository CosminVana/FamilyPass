import { continueUnlock, pendingUnlockConflictsWith } from '~/features/Unlock';
import { forgetLoginPassword, getLoginPassword } from '~/security/sessionSecrets';
import { commandErrors, useChangeLoginPasswordMutation } from '~/store';

export const CURRENT_PASSWORD_FIELD = 'CurrentPassword';
export const NEW_PASSWORD_FIELD = 'NewPassword';
export const LOCKED_OUT_ERROR = 'LockedOut';

export type ChangeLoginPasswordResult =
  | { status: 'changed'; unlocked: boolean }
  | { status: 'similarToMaster' }
  | { status: 'rejected'; message: string }
  | { status: 'expired' }
  | { status: 'lockedOut' }
  | { status: 'tooManyRequests' }
  | { status: 'failed' };

const classify = (error: unknown): ChangeLoginPasswordResult => {
  const errors = commandErrors(error);
  if (errors?.[LOCKED_OUT_ERROR]) return { status: 'lockedOut' };
  if (errors?.[NEW_PASSWORD_FIELD]?.length)
    return { status: 'rejected', message: errors[NEW_PASSWORD_FIELD].join(' ') };
  if (errors?.[CURRENT_PASSWORD_FIELD]) return { status: 'expired' };
  if (typeof error === 'object' && error && 'status' in error && error.status === 429)
    return { status: 'tooManyRequests' };
  return { status: 'failed' };
};

export const useChangeLoginPassword = () => {
  const [changePassword] = useChangeLoginPasswordMutation();

  return async (newPassword: string): Promise<ChangeLoginPasswordResult> => {
    const currentPassword = getLoginPassword();
    if (!currentPassword) return { status: 'expired' };
    if (pendingUnlockConflictsWith(newPassword)) return { status: 'similarToMaster' };

    const result = await changePassword({ currentPassword, newPassword });
    if (result.error) return classify(result.error);

    forgetLoginPassword();
    return { status: 'changed', unlocked: continueUnlock() };
  };
};
