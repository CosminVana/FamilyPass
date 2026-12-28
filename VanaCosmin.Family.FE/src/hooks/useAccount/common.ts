import { commandErrors } from '~/store/api';

export const AUTO_LOCK_OPTIONS: readonly number[] = [1, 5, 15, 30, 60, 240];
export const CLIPBOARD_OPTIONS: readonly number[] = [10, 30, 60, 120, 300];

export const withCurrent = (options: readonly number[], current: number) =>
  options.includes(current) ? [...options] : [...options, current].toSorted((a, b) => a - b);

export const MAX_ACCOUNT_NAME_LENGTH = 100;

export const accountNameProblem = (name: string) =>
  name.trim().length > MAX_ACCOUNT_NAME_LENGTH ? 'tooLong' : undefined;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type EmailChangeProblem = 'invalid' | 'same' | 'taken' | 'failed';

export function emailChangeProblem(
  newEmail: string,
  currentEmail: string | undefined,
): EmailChangeProblem | undefined {
  const typed = newEmail.trim();
  if (!typed || typed.length > 256 || !EMAIL.test(typed)) return 'invalid';
  if (currentEmail && typed.toLowerCase() === currentEmail.toLowerCase()) return 'same';
  return undefined;
}

const TAKEN = 'Another account uses this email address.';
const SAME = 'This is already your email address.';

export function emailChangeFailure(error: unknown): EmailChangeProblem {
  const messages = commandErrors(error)?.NewEmail ?? [];
  if (messages.includes(TAKEN)) return 'taken';
  if (messages.includes(SAME)) return 'same';
  if (messages.length > 0) return 'invalid';
  return 'failed';
}
