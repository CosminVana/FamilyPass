import { rememberLoginPassword } from '~/security/sessionSecrets';
import { commandErrors, startSession, useAppDispatch, useLoginMutation } from '~/store';

export const LOCKED_OUT_ERROR = 'LockedOut';
export const EMAIL_NOT_CONFIRMED_ERROR = 'EmailNotConfirmed';

export type SignInResult =
  | { status: 'signedIn' }
  | { status: 'invalidCredentials' }
  | { status: 'lockedOut' }
  | { status: 'emailNotConfirmed' }
  | { status: 'tooManyRequests' }
  | { status: 'failed' };

export type Credentials = { email: string; password: string };

const classify = (error: unknown): SignInResult => {
  const errors = commandErrors(error);
  if (errors?.[LOCKED_OUT_ERROR]) return { status: 'lockedOut' };
  if (errors?.[EMAIL_NOT_CONFIRMED_ERROR]) return { status: 'emailNotConfirmed' };
  if (errors) return { status: 'invalidCredentials' };
  if (typeof error === 'object' && error && 'status' in error && error.status === 429)
    return { status: 'tooManyRequests' };
  return { status: 'failed' };
};

export const useSignIn = () => {
  const dispatch = useAppDispatch();
  const [login] = useLoginMutation();

  return async ({ email, password }: Credentials): Promise<SignInResult> => {
    const result = await login({ email, password });
    if (!result.data) return classify(result.error);

    rememberLoginPassword(password);
    dispatch(startSession(result.data.accessToken));
    return { status: 'signedIn' };
  };
};
