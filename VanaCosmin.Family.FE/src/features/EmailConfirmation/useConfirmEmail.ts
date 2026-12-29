import { type ConfirmEmailInput, useConfirmEmailMutation } from '~/store';

import { type ConfirmEmailProblem, confirmEmailProblem } from './confirmEmailProblem';

export type ConfirmEmailResult = { status: 'confirmed' } | { status: ConfirmEmailProblem };

export const useConfirmEmail = () => {
  const [confirmEmail] = useConfirmEmailMutation();

  return async (input: ConfirmEmailInput): Promise<ConfirmEmailResult> => {
    const result = await confirmEmail(input);
    return { status: result.error ? confirmEmailProblem(result.error) : 'confirmed' };
  };
};
