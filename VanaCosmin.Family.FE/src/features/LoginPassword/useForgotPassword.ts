import { commandErrors, useForgotPasswordMutation } from '~/store';

export type ForgotPasswordResult =
  | { status: 'sent' }
  | { status: 'tooManyRequests' }
  | { status: 'failed' };

export const useForgotPassword = () => {
  const [forgotPassword] = useForgotPasswordMutation();

  return async (email: string): Promise<ForgotPasswordResult> => {
    const result = await forgotPassword({ email });
    if (!result.error) return { status: 'sent' };

    const { error } = result;
    if (!commandErrors(error) && 'status' in error && error.status === 429)
      return { status: 'tooManyRequests' };
    return { status: 'failed' };
  };
};
