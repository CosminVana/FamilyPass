import { commandErrors, isTooManyRequests } from '~/store/api';

export type SignInProblem = 'refused' | 'tooManyRequests' | 'failed';

export const signInProblem = (error: unknown): SignInProblem => {
  if (commandErrors(error)) return 'refused';
  return isTooManyRequests(error) ? 'tooManyRequests' : 'failed';
};
