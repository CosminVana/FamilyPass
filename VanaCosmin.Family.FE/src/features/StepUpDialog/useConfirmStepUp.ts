import { commandErrors, setAccessToken, settleStepUp, useStepUpMutation } from '~/store';

export const PASSWORD_FIELD = 'Password';
export const LOCKED_OUT_ERROR = 'LockedOut';

export type ConfirmStepUpResult =
  | { status: 'confirmed' }
  | { status: 'wrongPassword' }
  | { status: 'lockedOut' }
  | { status: 'tooManyRequests' }
  | { status: 'failed' };

const classify = (error: unknown): ConfirmStepUpResult => {
  const errors = commandErrors(error);
  if (errors?.[LOCKED_OUT_ERROR]) return { status: 'lockedOut' };
  if (errors?.[PASSWORD_FIELD]) return { status: 'wrongPassword' };
  if (typeof error === 'object' && error && 'status' in error && error.status === 429)
    return { status: 'tooManyRequests' };
  return { status: 'failed' };
};

export const useConfirmStepUp = () => {
  const [stepUp] = useStepUpMutation();

  return async (password: string): Promise<ConfirmStepUpResult> => {
    const result = await stepUp({ password });
    if (result.error) return classify(result.error);

    setAccessToken(result.data.accessToken);
    settleStepUp(true);
    return { status: 'confirmed' };
  };
};
