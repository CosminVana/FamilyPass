import { describe, expect, it } from 'vitest';

import { commandErrors } from '../errors';

describe('commandErrors', () => {
  it('returns the errors of a 400 command response', () => {
    const errors = { LoginPassword: ['Too short.'] };

    expect(commandErrors({ status: 400, data: { isValid: false, errors } })).toEqual(errors);
  });

  it.each([
    [undefined],
    ['boom'],
    [{ status: 500, data: { errors: { '': ['x'] } } }],
    [{ status: 400, data: 'not json' }],
    [{ status: 'FETCH_ERROR', error: 'offline' }],
  ])('ignores anything else (%j)', (error) => {
    expect(commandErrors(error)).toBeUndefined();
  });
});
