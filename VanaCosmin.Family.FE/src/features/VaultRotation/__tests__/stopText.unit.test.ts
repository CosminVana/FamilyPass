import { describe, expect, it } from 'vitest';

import type { RotationOutcome } from '../rotateVault';
import { rotationAlarm } from '../stopText';

describe('rotationAlarm', () => {
  it.each<[string, RotationOutcome, string | undefined]>([
    ['an unconfirmed rotation', { result: 'unconfirmed' }, 'rotationUnconfirmed'],
    [
      'an older state',
      { result: 'stopped', reason: 'outdated', name: '' },
      'rotationStoppedOutdated',
    ],
    ['another key', { result: 'stopped', reason: 'otherKey', name: '' }, 'rotationStoppedOtherKey'],
    ['a changed key', { result: 'stopped', reason: 'keyChanged', name: 'Bob' }, undefined],
    ['a finished rotation', { result: 'done', report: [], unreadable: 0 }, undefined],
  ])('answers %s', (_, outcome, text) => {
    expect(rotationAlarm(outcome)).toBe(text);
  });
});
