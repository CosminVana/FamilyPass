import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useVisibility } from '../useVisibility';

describe('useVisibility', () => {
  it('starts hidden and toggles with onOpen / onClose', () => {
    const { result } = renderHook(() => useVisibility());
    expect(result.current.visibility).toBe(false);

    act(() => result.current.onOpen());
    expect(result.current.visibility).toBe(true);

    act(() => result.current.onClose());
    expect(result.current.visibility).toBe(false);
  });
});
