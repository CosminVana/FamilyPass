import type { ContactStatus } from './component';

export type PinComparison = 'new' | 'match' | 'verifiedMatch' | 'changed' | 'rejected';

export const contactStatusOf = (state: PinComparison): ContactStatus => {
  switch (state) {
    case 'verifiedMatch':
      return 'verified';
    case 'changed':
      return 'changed';
    case 'rejected':
      return 'rejected';
    default:
      return 'notCompared';
  }
};
