import { act, renderHook } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { describe, expect, it } from 'vitest';

import { RegistrationProvider } from '../context';
import { useRegistration } from '../useRegistration';

const wrapper = ({ children }: PropsWithChildren) => (
  <RegistrationProvider>{children}</RegistrationProvider>
);

describe('registration flow state', () => {
  it('keeps step 1 values while mounted and drops them on unmount', () => {
    const { result, unmount } = renderHook(() => useRegistration(), { wrapper });

    act(() =>
      result.current.saveAccount({ email: 'ana@example.com', loginPassword: 'x'.repeat(12) }),
    );
    expect(result.current.account?.email).toBe('ana@example.com');

    unmount();
    const { result: fresh } = renderHook(() => useRegistration(), { wrapper });
    expect(fresh.current.account).toBeUndefined();
  });

  it('saving step 1 again clears a previous server error', () => {
    const { result } = renderHook(() => useRegistration(), { wrapper });

    act(() => result.current.setLoginPasswordError('Breached.'));
    expect(result.current.loginPasswordError).toBe('Breached.');

    act(() =>
      result.current.saveAccount({ email: 'ana@example.com', loginPassword: 'y'.repeat(12) }),
    );
    expect(result.current.loginPasswordError).toBeUndefined();
  });

  it('must be used inside the provider', () => {
    expect(() => renderHook(() => useRegistration())).toThrow(/RegistrationProvider/);
  });
});
