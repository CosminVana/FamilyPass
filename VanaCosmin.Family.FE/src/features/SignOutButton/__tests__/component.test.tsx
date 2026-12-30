import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { getAccessToken, setAccessToken } from '~/store';
import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { unlockTestKeyRing } from '~/test/crypto';
import { server } from '~/test/server';

import { SignOutButton } from '../component';

afterEach(() => {
  keyRing.lock();
  setAccessToken(null);
});

describe('SignOutButton', () => {
  it('revokes the session server-side, forgets the token and locks the key ring', async () => {
    let logoutCalled = false;
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/logout`, () => {
        logoutCalled = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await unlockTestKeyRing();
    setAccessToken('token');
    const { user, store } = renderWithProviders(<SignOutButton />, {
      preloadedState: { auth: { status: 'signedIn' } },
    });

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(store.getState().auth.status).toBe('signedOut'));
    await waitFor(() => expect(logoutCalled).toBe(true));
    expect(getAccessToken()).toBeNull();
    expect(keyRing.isUnlocked()).toBe(false);
  });

  it('signs out locally even when the server call fails, and remembers to say so', async () => {
    server.use(http.post(`${MOCK_BASE_URL}/auth/logout`, () => HttpResponse.error()));
    const { user, store } = renderWithProviders(<SignOutButton />, {
      preloadedState: { auth: { status: 'signedIn' } },
    });

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() =>
      expect(store.getState().auth).toEqual({
        status: 'signedOut',
        notice: 'signOutUnconfirmed',
      }),
    );
  });
});
