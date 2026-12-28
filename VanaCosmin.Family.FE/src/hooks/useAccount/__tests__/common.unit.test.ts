import { describe, expect, it } from 'vitest';

import {
  accountNameProblem,
  AUTO_LOCK_OPTIONS,
  emailChangeFailure,
  emailChangeProblem,
  withCurrent,
} from '../common';

const badRequest = (messages: string[]) => ({
  status: 400,
  data: { isValid: false, errors: { NewEmail: messages } },
});

describe('preference choices', () => {
  it('keeps the saved value selectable when it is not one of the choices', () => {
    expect(withCurrent(AUTO_LOCK_OPTIONS, 15)).toEqual([...AUTO_LOCK_OPTIONS]);
    expect(withCurrent([1, 5, 15], 10)).toEqual([1, 5, 10, 15]);
  });
});

describe('checks', () => {
  it('limits the name to 100 characters', () => {
    expect(accountNameProblem('Ana')).toBeUndefined();
    expect(accountNameProblem('a'.repeat(101))).toBe('tooLong');
  });

  it('wants a valid address that differs from the current one', () => {
    expect(emailChangeProblem('nope', 'ana@example.com')).toBe('invalid');
    expect(emailChangeProblem(' ANA@example.com ', 'ana@example.com')).toBe('same');
    expect(emailChangeProblem('ana.new@example.com', 'ana@example.com')).toBeUndefined();
  });

  it('tells a taken address from other refusals', () => {
    expect(emailChangeFailure(badRequest(['Another account uses this email address.']))).toBe(
      'taken',
    );
    expect(emailChangeFailure(badRequest(['This is already your email address.']))).toBe('same');
    expect(emailChangeFailure(badRequest(['Enter a valid email address.']))).toBe('invalid');
    expect(emailChangeFailure({ status: 500 })).toBe('failed');
  });
});
