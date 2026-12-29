import { commandErrors } from '~/store';

export type ConfirmEmailProblem =
  | 'wrongPassword'
  | 'lockedOut'
  | 'invalidLink'
  | 'tooManyRequests'
  | 'failed';

const isTooManyRequests = (error: unknown) =>
  typeof error === 'object' && error !== null && 'status' in error && error.status === 429;

export const confirmEmailProblem = (error: unknown): ConfirmEmailProblem => {
  const errors = commandErrors(error);
  if (errors?.LoginPassword) return 'wrongPassword';
  if (errors?.LockedOut) return 'lockedOut';
  if (errors) return 'invalidLink';
  if (isTooManyRequests(error)) return 'tooManyRequests';
  return 'failed';
};
