import { useResendEmailConfirmationMutation } from '~/store';

export type ResendConfirmationResult =
  | { status: 'sent' }
  | { status: 'tooManyRequests' }
  | { status: 'failed' };

export const useResendConfirmation = () => {
  const [resend] = useResendEmailConfirmationMutation();

  return async (email: string): Promise<ResendConfirmationResult> => {
    const result = await resend({ email });
    if (!result.error) return { status: 'sent' };

    const { error } = result;
    if ('status' in error && error.status === 429) return { status: 'tooManyRequests' };
    return { status: 'failed' };
  };
};
