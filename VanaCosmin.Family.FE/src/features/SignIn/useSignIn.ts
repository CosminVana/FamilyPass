import { rememberLoginPassword } from '~/security/sessionSecrets';
import { signOutSettled, startSession, useAppDispatch, useLoginMutation } from '~/store';

import { type SignInProblem, signInProblem } from './signInProblem';

export type SignInResult = { status: 'signedIn' } | { status: SignInProblem };

export type Credentials = { email: string; password: string };

export const useSignIn = () => {
  const dispatch = useAppDispatch();
  const [login] = useLoginMutation();

  return async ({ email, password }: Credentials): Promise<SignInResult> => {
    await signOutSettled();
    const result = await login({ email, password });
    if (!result.data) return { status: signInProblem(result.error) };

    rememberLoginPassword(password);
    dispatch(startSession(result.data.accessToken));
    return { status: 'signedIn' };
  };
};
