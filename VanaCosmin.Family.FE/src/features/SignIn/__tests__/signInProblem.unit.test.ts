import { describe, expect, it } from 'vitest';

import { signInProblem } from '../signInProblem';

describe('signInProblem', () => {
  it.each([
    [
      'any refusal',
      { status: 400, data: { isValid: false, errors: { '': ['Wrong email or password'] } } },
      'refused',
    ],
    ['too many requests', { status: 429, data: undefined }, 'tooManyRequests'],
    ['a server error', { status: 500, data: undefined }, 'failed'],
    ['a network failure', { status: 'FETCH_ERROR', error: 'x' }, 'failed'],
  ])('maps %s', (_, error, expected) => {
    expect(signInProblem(error)).toBe(expected);
  });
});
