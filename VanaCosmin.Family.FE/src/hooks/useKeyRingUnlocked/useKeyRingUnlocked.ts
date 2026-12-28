import { useSyncExternalStore } from 'react';

import { keyRing } from '~/crypto';

const subscribe = (onChange: () => void) => {
  const offLocked = keyRing.onLocked(onChange);
  const offUnlocked = keyRing.onUnlocked(onChange);
  return () => {
    offLocked();
    offUnlocked();
  };
};

export const useKeyRingUnlocked = (): boolean =>
  useSyncExternalStore(subscribe, keyRing.isUnlocked);
