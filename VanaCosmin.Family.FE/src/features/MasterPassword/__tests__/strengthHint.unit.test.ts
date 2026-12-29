import { describe, expect, it } from 'vitest';

import translations from '~/locales/en/translation.json';
import type { WeaknessReason } from '~/security/passwordStrength';

import { strengthHint } from '../strengthHint';

const t = (key: string, options?: Record<string, unknown>) =>
  (translations as Record<string, string>)[key].replace('{{time}}', String(options?.time));

describe('strengthHint', () => {
  it('is empty without a password and while the estimate is loading', () => {
    expect(strengthHint(t, '', { score: 4, failed: false })).toBeUndefined();
    expect(strengthHint(t, 'abc', { failed: false })).toBeUndefined();
  });

  it('says when the check could not load', () => {
    expect(strengthHint(t, 'abc', { failed: true })).toBe(translations.strengthUnavailable);
  });

  it('shows the crack time of an accepted password', () => {
    expect(
      strengthHint(t, 'abc', {
        score: 3,
        crackTime: 'centuries',
        reasons: ['common'],
        failed: false,
      }),
    ).toBe('Time to crack: centuries');
  });

  it('says why a password is refused, with at most two reasons', () => {
    expect(
      strengthHint(t, 'abc', { score: 2, reasons: ['common', 'date', 'name'], failed: false }),
    ).toBe(
      "Too easy to guess. It's built on common words or passwords. It contains a year or a date. Use four or more unrelated words.",
    );
  });

  it.each<WeaknessReason>(['personal', 'common', 'name', 'date', 'keyboard', 'sequence', 'repeat'])(
    'has a text for "%s"',
    (reason) => {
      expect(strengthHint(t, 'abc', { score: 1, reasons: [reason], failed: false })).toMatch(
        /^Too easy to guess\. .+\. Use four or more unrelated words\.$/,
      );
    },
  );
});
