import { describe, expect, it } from 'vitest';

import en from '~/locales/en/translation.json';

import type { RotationOutcome } from '../rotateVault';
import { rotationAlarm, rotationQuestionText } from '../stopText';

describe('rotationAlarm', () => {
  it.each<[string, RotationOutcome, string | undefined]>([
    ['an unconfirmed rotation', { result: 'unconfirmed' }, 'rotationUnconfirmed'],
    [
      'an older state',
      { result: 'stopped', reason: 'outdated', name: '' },
      'rotationStoppedOutdated',
    ],
    ['another key', { result: 'stopped', reason: 'otherKey', name: '' }, 'rotationStoppedOtherKey'],
    [
      'an unsigned or wrongly signed member list',
      { result: 'stopped', reason: 'rosterRefused', name: '' },
      'rotationStoppedRosterRefused',
    ],
    [
      'other people in a personal vault',
      { result: 'stopped', reason: 'personalShared', name: '' },
      'rotationStoppedPersonalShared',
    ],
    ['a changed key', { result: 'stopped', reason: 'keyChanged', name: 'Bob' }, undefined],
    ['damaged data', { result: 'stopped', reason: 'damaged', name: 'Home' }, undefined],
    ['a finished rotation', { result: 'done', report: [] }, undefined],
  ])('answers %s', (_, outcome, text) => {
    expect(rotationAlarm(outcome)).toBe(text);
  });
});

describe('rotationQuestionText', () => {
  it.each(['unpinned', 'keyChanged'] as const)(
    'suggests removing someone with %s keys only when they do not own the vault',
    (reason) => {
      const texts: Record<string, string> = en;

      expect(texts[rotationQuestionText(reason, false)]).toMatch(/remove them/);
      expect(texts[rotationQuestionText(reason, true)]).toMatch(/can't be removed/);
    },
  );
});
