export const FREE_UNLOCK_ATTEMPTS = 5;
export const MAX_UNLOCK_DELAY_SECONDS = 30;

export const unlockDelaySeconds = (failedAttempts: number): number =>
  failedAttempts < FREE_UNLOCK_ATTEMPTS
    ? 0
    : Math.min(MAX_UNLOCK_DELAY_SECONDS, 2 ** (failedAttempts - FREE_UNLOCK_ATTEMPTS + 1));
