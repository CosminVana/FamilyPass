import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RESEND_COOLDOWN_SECONDS, useResendCooldown } from '../useResendCooldown';

beforeEach(() => vi.useFakeTimers());

const tick = (seconds: number) => {
  for (let i = 0; i < seconds; i++) act(() => vi.advanceTimersByTime(1000));
};
afterEach(() => vi.useRealTimers());

describe('useResendCooldown', () => {
  it('is idle until started, then counts down to zero', () => {
    const { result } = renderHook(() => useResendCooldown());
    expect(result.current.secondsLeft).toBe(0);

    act(() => result.current.start());
    expect(result.current.secondsLeft).toBe(RESEND_COOLDOWN_SECONDS);

    tick(10);
    expect(result.current.secondsLeft).toBe(RESEND_COOLDOWN_SECONDS - 10);

    tick(RESEND_COOLDOWN_SECONDS);
    expect(result.current.secondsLeft).toBe(0);
  });

  it('can be restarted with another length', () => {
    const { result } = renderHook(() => useResendCooldown(5));

    act(() => result.current.start());
    tick(5);
    expect(result.current.secondsLeft).toBe(0);

    act(() => result.current.start());
    expect(result.current.secondsLeft).toBe(5);
  });
});
