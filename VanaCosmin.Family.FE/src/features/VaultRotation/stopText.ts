import type { RotationOutcome } from './rotateVault';
import type { RotationQuestion, RotationStopReason } from './rotation';

const STOP_TEXT: Record<RotationStopReason, string> = {
  notInRoster: 'rotationStoppedNotInRoster',
  keyChanged: 'rotationStoppedKeyChanged',
  stillListed: 'rotationStoppedStillListed',
  listChanged: 'rotationStoppedListChanged',
  contactsUnavailable: 'rotationStoppedContactsUnavailable',
  outdated: 'rotationStoppedOutdated',
  otherKey: 'rotationStoppedOtherKey',
  unpinned: 'rotationStoppedUnpinned',
  rosterRefused: 'rotationStoppedRosterRefused',
  notManager: 'rotationStoppedNotManager',
  personalShared: 'rotationStoppedPersonalShared',
  damaged: 'rotationStoppedDamaged',
};

export const rotationStopText = (reason: RotationStopReason) => STOP_TEXT[reason];

const ALARMS = new Set<RotationStopReason>([
  'stillListed',
  'outdated',
  'otherKey',
  'rosterRefused',
  'personalShared',
]);

export function rotationAlarm(outcome: RotationOutcome): string | undefined {
  if (outcome.result === 'unconfirmed') return 'rotationUnconfirmed';
  return outcome.result === 'stopped' && ALARMS.has(outcome.reason)
    ? rotationStopText(outcome.reason)
    : undefined;
}

export const rotationQuestionText = (
  reason: RotationQuestion['reason'],
  aboutOwner: boolean,
): string => {
  if (reason === 'unpinned')
    return aboutOwner ? 'rotationAskUnpinnedOwnerText' : 'rotationAskUnpinnedText';
  return aboutOwner ? 'rotationAskChangedOwnerText' : 'rotationAskChangedText';
};
