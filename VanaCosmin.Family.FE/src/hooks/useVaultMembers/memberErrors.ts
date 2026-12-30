import { keyRing } from '~/crypto';
import { isTooManyRequests, LOCKED_ERROR } from '~/store';

export type MemberActionResult =
  | 'done'
  | 'locked'
  | 'forbidden'
  | 'conflict'
  | 'invalid'
  | 'tooMany'
  | 'failed';

const status = (error: unknown) =>
  error && typeof error === 'object' && 'status' in error ? error.status : undefined;

export function classifyMemberError(error: unknown): Exclude<MemberActionResult, 'done'> {
  if (!keyRing.isUnlocked()) return 'locked';
  if (error && typeof error === 'object' && 'error' in error && error.error === LOCKED_ERROR)
    return 'locked';
  const code = status(error);
  if (code === 403 || code === 404) return 'forbidden';
  if (code === 409) return 'conflict';
  if (code === 400) return 'invalid';
  if (isTooManyRequests(error)) return 'tooMany';
  return 'failed';
}
