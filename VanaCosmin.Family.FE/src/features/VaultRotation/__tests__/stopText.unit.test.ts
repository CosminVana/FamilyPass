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
    ['a finished rotation', { result: 'done', report: [], unreadable: 0 }, undefined],
  ])('answers %s', (_, outcome, text) => {
    expect(rotationAlarm(outcome)).toBe(text);
  });
});
