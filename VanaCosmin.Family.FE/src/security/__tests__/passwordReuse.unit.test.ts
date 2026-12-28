import { describe, expect, it } from 'vitest';

import { isPasswordReuse, normalizeForReuseCheck, reuseCandidates } from '../passwordReuse';

describe('passwordReuse', () => {
  it('flags identical passwords', () => {
    expect(isPasswordReuse('lantern-harbor-7', 'lantern-harbor-7')).toBe(true);
  });

  it.each([
    ['Lantern-Harbor-7', 'lantern-harbor-7'],
    ['lantern-harbor-8!', 'lantern-harbor-7'],
    ['LANTERN-HARBOR', 'lantern-harbor-2024!!'],
    ['lantern-harbor', 'lantern-harbor-7'],
  ])('flags %s as reuse of %s (case, trailing digits and symbols)', (master, login) => {
    expect(isPasswordReuse(master, login)).toBe(true);
  });

  it.each([
    ['Velvet-Comet-Juniper-41', 'lantern-harbor-7'],
    ['7-lantern-harbor', 'lantern-harbor-7'],
    ['lantern-harbor-x', 'lantern-harbor-7'],
  ])('accepts %s next to %s', (master, login) => {
    expect(isPasswordReuse(master, login)).toBe(false);
  });

  it('does not flag empty values or passwords made only of digits and symbols that differ', () => {
    expect(isPasswordReuse('', 'lantern-harbor-7')).toBe(false);
    expect(isPasswordReuse('lantern-harbor-7', '')).toBe(false);
    expect(isPasswordReuse('123456789012', '999999999999')).toBe(false);
  });

  it('normalizes case and trailing digits and symbols only', () => {
    expect(normalizeForReuseCheck('Ab-12cD-34!')).toBe('ab-12cd');
  });
});

describe('reuseCandidates', () => {
  it('tries the password as typed, in lower case and without trailing digits or symbols', () => {
    expect(reuseCandidates('Summer-Breeze-2024!')).toEqual([
      'Summer-Breeze-2024!',
      'summer-breeze-2024!',
      'Summer-Breeze',
      'summer-breeze',
    ]);
  });

  it('drops repeats and empty spellings', () => {
    expect(reuseCandidates('plain')).toEqual(['plain']);
    expect(reuseCandidates('2024')).toEqual(['2024']);
  });
});
