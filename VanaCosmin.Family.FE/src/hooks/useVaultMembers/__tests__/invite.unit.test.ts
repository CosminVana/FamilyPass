import { describe, expect, it } from 'vitest';

import { accessEndDate } from '../invite';

describe('accessEndDate', () => {
  const now = new Date('2026-12-23T10:00:00.000Z');

  it('has no end by default and counts days from now', () => {
    expect(accessEndDate('never', now)).toBeNull();
    expect(accessEndDate('day', now)).toBe('2026-12-24T10:00:00.000Z');
    expect(accessEndDate('week', now)).toBe('2026-12-30T10:00:00.000Z');
    expect(accessEndDate('month', now)).toBe('2027-01-22T10:00:00.000Z');
  });

  it('ends a custom date at the end of that day, and needs a date', () => {
    const custom = new Date(2027, 0, 5, 8, 30);
    const end = new Date(accessEndDate('custom', now, custom) ?? '');
    expect([
      end.getFullYear(),
      end.getMonth(),
      end.getDate(),
      end.getHours(),
      end.getMinutes(),
    ]).toEqual([2027, 0, 5, 23, 59]);
    expect(accessEndDate('custom', now, null)).toBeNull();
    expect(accessEndDate('custom', now, new Date('nope'))).toBeNull();
  });
});
