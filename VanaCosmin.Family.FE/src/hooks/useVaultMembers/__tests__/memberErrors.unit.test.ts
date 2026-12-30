import { beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';

import { classifyMemberError } from '../memberErrors';

describe('classifyMemberError', () => {
  beforeEach(() => {
    vi.spyOn(keyRing, 'isUnlocked').mockReturnValue(true);
  });

  it.each([
    [400, 'invalid'],
    [404, 'forbidden'],
    [409, 'conflict'],
    [429, 'tooMany'],
    [500, 'failed'],
  ])('maps status %s to %s', (status, expected) => {
    expect(classifyMemberError({ status })).toBe(expected);
  });
});
