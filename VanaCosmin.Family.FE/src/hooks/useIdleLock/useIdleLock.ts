import { useEffect } from 'react';

import { keyRing } from '~/crypto';

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
const MS_PER_MINUTE = 60_000;

export const useIdleLock = (idleMinutes: number): void => {
  useEffect(() => {
    const limit = idleMinutes * MS_PER_MINUTE;
    let lastActivity = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const lockIfIdle = () => {
      if (Date.now() - lastActivity < limit) return false;
      keyRing.lock();
      return true;
    };

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => {
          if (!lockIfIdle()) schedule();
        },
        limit - (Date.now() - lastActivity),
      );
    };

    const onActivity = () => {
      lastActivity = Date.now();
    };

    const onReturn = () => {
      if (document.visibilityState === 'hidden') return;
      if (!lockIfIdle()) onActivity();
    };

    ACTIVITY_EVENTS.forEach((type) => window.addEventListener(type, onActivity, { passive: true }));
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    schedule();

    return () => {
      clearTimeout(timer);
      ACTIVITY_EVENTS.forEach((type) => window.removeEventListener(type, onActivity));
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [idleMinutes]);
};
