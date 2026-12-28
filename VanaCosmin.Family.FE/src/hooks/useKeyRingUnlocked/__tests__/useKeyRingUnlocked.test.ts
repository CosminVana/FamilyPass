import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { initSodium, keyRing } from '~/crypto';
import { makeTestAccount } from '~/test/crypto';

import { useKeyRingUnlocked } from '../useKeyRingUnlocked';

afterEach(() => keyRing.lock());

describe('useKeyRingUnlocked', () => {
  it('follows the key ring through unlock and lock', async () => {
    await initSodium();
    const { result } = renderHook(() => useKeyRingUnlocked());
    expect(result.current).toBe(false);

    act(() => keyRing.unlock(makeTestAccount()));
    expect(result.current).toBe(true);

    act(() => keyRing.lock());
    expect(result.current).toBe(false);
  });

  it('stops listening after unmount', async () => {
    await initSodium();
    const { result, unmount } = renderHook(() => useKeyRingUnlocked());
    unmount();

    keyRing.unlock(makeTestAccount());
    expect(result.current).toBe(false);
  });
});
