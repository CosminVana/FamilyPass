import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { describe, expect, it } from 'vitest';

import { setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { setMockPreferences } from '~/test/handlers/account';
import { server } from '~/test/server';

import { usePreferences } from '../usePreferences';

const setup = () => {
  const store = setupStore({ auth: { status: 'signedIn' } });
  const wrapper = ({ children }: PropsWithChildren) => (
    <Provider store={store}>{children}</Provider>
  );
  return renderHook(() => usePreferences(), { wrapper });
};

describe('usePreferences', () => {
  it('starts with the defaults and then follows the saved preferences', async () => {
    setMockPreferences({ autoLockMinutes: 5, clipboardClearSeconds: 60 });

    const { result } = setup();

    expect(result.current).toEqual({ autoLockMinutes: 15, clipboardClearSeconds: 30 });
    await waitFor(() =>
      expect(result.current).toEqual({ autoLockMinutes: 5, clipboardClearSeconds: 60 }),
    );
  });

  it('keeps the defaults when the preferences cannot be loaded', async () => {
    let requests = 0;
    server.use(
      http.get(`${MOCK_BASE_URL}/account/preferences`, () => {
        requests += 1;
        return new HttpResponse(null, { status: 500 });
      }),
    );

    const { result } = setup();
    await waitFor(() => expect(requests).toBe(1));

    expect(result.current).toEqual({ autoLockMinutes: 15, clipboardClearSeconds: 30 });
  });
});
