import { renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it } from 'vitest';

import { getLoginPassword } from '~/security/sessionSecrets';
import { describeDevice, getAccessToken, setAccessToken, setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import { useSignIn } from '../useSignIn';

afterEach(() => setAccessToken(null));

const credentials = { email: 'ana@example.com', password: 'a long login password' };

const setup = () => {
  const store = setupStore({ auth: { status: 'signedOut' } });
  const wrapper = ({ children }: PropsWithChildren) => (
    <Provider store={store}>{children}</Provider>
  );
  return { store, signIn: renderHook(() => useSignIn(), { wrapper }).result.current };
};

const respondWith = (body: Record<string, unknown>, status: number) =>
  server.use(http.post(`${MOCK_BASE_URL}/auth/login`, () => HttpResponse.json(body, { status })));

describe('useSignIn', () => {
  it('sends the credentials with this device name and starts the session', async () => {
    let body: unknown;
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/login`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ accessToken: 'new-token', expiresIn: 600, tokenType: 'Bearer' });
      }),
    );
    const { store, signIn } = setup();

    expect(await signIn(credentials)).toEqual({ status: 'signedIn' });

    expect(body).toEqual({ ...credentials, deviceName: describeDevice() });
    expect(getAccessToken()).toBe('new-token');
    expect(store.getState().auth.status).toBe('signedIn');
    expect(getLoginPassword()).toBe(credentials.password);
  });

  it.each([
    [
      'wrong credentials',
      { isValid: false, errors: { '': ['Invalid username or password'] } },
      400,
      'invalidCredentials',
    ],
    ['a lockout', { isValid: false, errors: { LockedOut: ['Locked'] } }, 400, 'lockedOut'],
    [
      'an unconfirmed email',
      { isValid: false, errors: { EmailNotConfirmed: ['x'] } },
      400,
      'emailNotConfirmed',
    ],
    ['rate limiting', {}, 429, 'tooManyRequests'],
    ['a server error', {}, 500, 'failed'],
  ])('maps %s to %s and starts no session', async (_, body, status, expected) => {
    respondWith(body, status);
    const { store, signIn } = setup();

    expect(await signIn(credentials)).toEqual({ status: expected });

    expect(store.getState().auth.status).toBe('signedOut');
    expect(getAccessToken()).toBeNull();
    expect(getLoginPassword()).toBeUndefined();
  });
});
