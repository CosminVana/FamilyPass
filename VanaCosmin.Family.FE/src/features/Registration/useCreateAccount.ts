import { useRegisterMutation } from '~/store';

import { buildRegistration, discardSecrets, type RegistrationValues } from './buildRegistration';
import { commandErrors, LOGIN_PASSWORD_FIELD } from './errors';

export type CreateAccountResult =
  | { status: 'registered' }
  | { status: 'loginPasswordRejected'; message: string }
  | { status: 'failed' };

export const useCreateAccount = () => {
  const [register] = useRegisterMutation();

  return async (values: RegistrationValues): Promise<CreateAccountResult> => {
    const { request, secrets } = await buildRegistration(values);
    discardSecrets(secrets);

    const registered = await register(request);
    if (!registered.error) return { status: 'registered' };

    const loginPasswordErrors = commandErrors(registered.error)?.[LOGIN_PASSWORD_FIELD];
    return loginPasswordErrors?.length
      ? { status: 'loginPasswordRejected', message: loginPasswordErrors.join(' ') }
      : { status: 'failed' };
  };
};
