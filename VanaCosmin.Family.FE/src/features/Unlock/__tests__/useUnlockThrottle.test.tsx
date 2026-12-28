import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FREE_UNLOCK_ATTEMPTS, MAX_UNLOCK_DELAY_SECONDS, unlockDelaySeconds } from '../common';
import { useUnlockThrottle } from '../useUnlockThrottle';

describe('unlockDelaySeconds', () => {
  it('is free for the first attempts, then doubles up to the maximum', () => {
    const delays = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 20].map(unlockDelaySeconds);

    expect(delays).toEqual([0, 0, 0, 0, 0, 2, 4, 8, 16, MAX_UNLOCK_DELAY_SECONDS, 30]);
    expect(FREE_UNLOCK_ATTEMPTS).toBe(5);
  });
});

describe('useUnlockThrottle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const fail = (result: { current: ReturnType<typeof useUnlockThrottle> }, times: number) => {
    for (let i = 0; i < times; i++) act(() => result.current.recordFailure());
  };

  it('does not delay the first four wrong passwords', () => {
    const { result } = renderHook(() => useUnlockThrottle());

    fail(result, 4);

    expect(result.current.secondsLeft).toBe(0);
  });

  it('delays from the fifth wrong password on and counts down every second', () => {
    const { result } = renderHook(() => useUnlockThrottle());

    fail(result, 5);
    expect(result.current.secondsLeft).toBe(2);

    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.secondsLeft).toBe(1);
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.secondsLeft).toBe(0);
  });

  it('increases the delay with every further failure', () => {
    const { result } = renderHook(() => useUnlockThrottle());

    fail(result, 6);

    expect(result.current.secondsLeft).toBe(4);
  });

  it('starts over after a successful unlock', () => {
    const { result } = renderHook(() => useUnlockThrottle());
    fail(result, 6);

    act(() => result.current.reset());
    expect(result.current.secondsLeft).toBe(0);

    fail(result, 4);
    expect(result.current.secondsLeft).toBe(0);
  });
});
