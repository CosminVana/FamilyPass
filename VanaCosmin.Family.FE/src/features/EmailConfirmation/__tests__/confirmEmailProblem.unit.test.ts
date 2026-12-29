import { describe, expect, it } from 'vitest';

import { confirmEmailProblem } from '../confirmEmailProblem';

const rejected = (key: string) => ({
  status: 400,
  data: { isValid: false, errors: { [key]: ['message'] } },
});

describe('confirmEmailProblem', () => {
  it.each([
    ['a wrong login password', rejected('LoginPassword'), 'wrongPassword'],
    ['a lockout', rejected('LockedOut'), 'lockedOut'],
    ['a bad or expired link', rejected(''), 'invalidLink'],
    ['rate limiting', { status: 429, data: undefined }, 'tooManyRequests'],
    ['a server error', { status: 500, data: undefined }, 'failed'],
    ['a network error', { status: 'FETCH_ERROR' as const, error: 'offline' }, 'failed'],
  ])('recognises %s', (_, error, expected) => {
    expect(confirmEmailProblem(error)).toBe(expected);
  });
});
