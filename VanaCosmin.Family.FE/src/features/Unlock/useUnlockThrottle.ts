import { useEffect, useState } from 'react';

import { unlockDelaySeconds } from './common';

export const useUnlockThrottle = () => {
  const [state, setState] = useState({ failures: 0, secondsLeft: 0 });
  const { secondsLeft } = state;

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(
      () => setState((current) => ({ ...current, secondsLeft: current.secondsLeft - 1 })),
      1000,
    );
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  return {
    secondsLeft,
    recordFailure: () =>
      setState(({ failures }) => ({
        failures: failures + 1,
        secondsLeft: unlockDelaySeconds(failures + 1),
      })),
    reset: () => setState({ failures: 0, secondsLeft: 0 }),
  };
};
