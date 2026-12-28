import { commandErrors, useConfirmEmailMutation } from '~/store';

export type ConfirmEmailResult =
  | { status: 'confirmed' }
  | { status: 'invalidLink' }
  | { status: 'tooManyRequests' }
  | { status: 'failed' };

export const useConfirmEmail = () => {
  const [confirmEmail] = useConfirmEmailMutation();

  return async (userId: string, token: string): Promise<ConfirmEmailResult> => {
    const result = await confirmEmail({ userId, token });
    if (!result.error) return { status: 'confirmed' };

    const { error } = result;
    if (commandErrors(error)) return { status: 'invalidLink' };
    if ('status' in error && error.status === 429) return { status: 'tooManyRequests' };
    return { status: 'failed' };
  };
};
