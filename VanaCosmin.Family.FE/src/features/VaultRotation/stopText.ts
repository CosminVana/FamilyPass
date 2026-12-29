import type { RotationOutcome } from './rotateVault';
import type { RotationStopReason } from './rotation';

const STOP_TEXT: Record<RotationStopReason, string> = {
  notInRoster: 'rotationStoppedNotInRoster',
  keyChanged: 'rotationStoppedKeyChanged',
  stillListed: 'rotationStoppedStillListed',
  listChanged: 'rotationStoppedListChanged',
  contactsUnavailable: 'rotationStoppedContactsUnavailable',
  outdated: 'rotationStoppedOutdated',
  otherKey: 'rotationStoppedOtherKey',
};

export const rotationStopText = (reason: RotationStopReason) => STOP_TEXT[reason];

const ALARMS = new Set<RotationStopReason>(['stillListed', 'outdated', 'otherKey']);

export function rotationAlarm(outcome: RotationOutcome): string | undefined {
  if (outcome.result === 'unconfirmed') return 'rotationUnconfirmed';
  return outcome.result === 'stopped' && ALARMS.has(outcome.reason)
    ? rotationStopText(outcome.reason)
    : undefined;
}
