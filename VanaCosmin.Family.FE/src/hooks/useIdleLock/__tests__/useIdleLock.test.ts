import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import { unlockTestKeyRing } from '~/test/crypto';

import { useIdleLock } from '../useIdleLock';

const MINUTE = 60_000;

beforeAll(async () => {
  await unlockTestKeyRing();
  keyRing.lock();
});

beforeEach(async () => {
  vi.useFakeTimers();
  await unlockTestKeyRing();
});

afterEach(() => {
  keyRing.lock();
  vi.useRealTimers();
});

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('useIdleLock', () => {
  it('locks the key ring after the idle time', () => {
    renderHook(() => useIdleLock(1));

    advance(MINUTE - 1000);
    expect(keyRing.isUnlocked()).toBe(true);

    advance(1000);
    expect(keyRing.isUnlocked()).toBe(false);
  });

  it.each(['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'])(
    'a %s event counts as activity and restarts the idle time',
    (type) => {
      renderHook(() => useIdleLock(1));

      advance(50_000);
      window.dispatchEvent(new Event(type));
      advance(50_000);
      expect(keyRing.isUnlocked()).toBe(true);

      advance(10_000);
      expect(keyRing.isUnlocked()).toBe(false);
    },
  );

  it('uses the configured minutes, and restarts when they change', () => {
    const { rerender } = renderHook(({ minutes }) => useIdleLock(minutes), {
      initialProps: { minutes: 15 },
    });

    advance(5 * MINUTE);
    rerender({ minutes: 2 });
    advance(MINUTE);
    expect(keyRing.isUnlocked()).toBe(true);

    advance(MINUTE);
    expect(keyRing.isUnlocked()).toBe(false);
  });

  it('locks at once when the tab comes back after the limit passed (sleep, throttled timers)', () => {
    renderHook(() => useIdleLock(1));

    vi.setSystemTime(Date.now() + 5 * MINUTE);
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    expect(keyRing.isUnlocked()).toBe(false);
  });

  it('coming back before the limit counts as activity', () => {
    renderHook(() => useIdleLock(1));

    advance(40_000);
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    advance(40_000);

    expect(keyRing.isUnlocked()).toBe(true);
  });

  it('stops watching when it unmounts', () => {
    const { unmount } = renderHook(() => useIdleLock(1));

    unmount();
    advance(10 * MINUTE);

    expect(keyRing.isUnlocked()).toBe(true);
  });

  it('wipes the key buffers when it locks', () => {
    renderHook(() => useIdleLock(1));
    const lock = vi.spyOn(keyRing, 'lock');

    advance(MINUTE);

    expect(lock).toHaveBeenCalledOnce();
    expect(() => keyRing.authKey()).toThrow(/locked/);
  });
});
