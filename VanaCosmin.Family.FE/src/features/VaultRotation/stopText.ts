import type { RotationStopReason } from './rotation';

const STOP_TEXT: Record<RotationStopReason, string> = {
  notInRoster: 'rotationStoppedNotInRoster',
  keyChanged: 'rotationStoppedKeyChanged',
  stillListed: 'rotationStoppedStillListed',
  listChanged: 'rotationStoppedListChanged',
  contactsUnavailable: 'rotationStoppedContactsUnavailable',
};

export const rotationStopText = (reason: RotationStopReason) => STOP_TEXT[reason];
