import { useEffect, useState } from 'react';

export const RESEND_COOLDOWN_SECONDS = 60;

export const useResendCooldown = (seconds = RESEND_COOLDOWN_SECONDS, startRunning = false) => {
  const [secondsLeft, setSecondsLeft] = useState(startRunning ? seconds : 0);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((current) => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  return { secondsLeft, start: () => setSecondsLeft(seconds) };
};
