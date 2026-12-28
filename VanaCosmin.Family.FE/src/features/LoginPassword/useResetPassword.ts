import { commandErrors, endSession, useAppDispatch, useResetPasswordMutation } from '~/store';

import { NEW_PASSWORD_FIELD } from './useChangeLoginPassword';

export type ResetPasswordResult =
  | { status: 'reset' }
  | { status: 'invalidLink' }
  | { status: 'rejected'; message: string }
  | { status: 'tooManyRequests' }
  | { status: 'failed' };

export const useResetPassword = () => {
  const dispatch = useAppDispatch();
  const [resetPassword] = useResetPasswordMutation();

  return async (
    userId: string,
    token: string,
    newPassword: string,
  ): Promise<ResetPasswordResult> => {
    const result = await resetPassword({ userId, token, newPassword });
    if (!result.error) {
      dispatch(endSession());
      return { status: 'reset' };
    }

    const { error } = result;
    const errors = commandErrors(error);
    if (errors?.[NEW_PASSWORD_FIELD]?.length)
      return { status: 'rejected', message: errors[NEW_PASSWORD_FIELD].join(' ') };
    if (errors) return { status: 'invalidLink' };
    if ('status' in error && error.status === 429) return { status: 'tooManyRequests' };
    return { status: 'failed' };
  };
};
