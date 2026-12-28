import { renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { describe, expect, it } from 'vitest';

import { setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import { useResetPassword } from '../useResetPassword';

const URL = `${MOCK_BASE_URL}/auth/reset-password`;

const setup = () => {
  const store = setupStore({ auth: { status: 'signedIn' } });
  const wrapper = ({ children }: PropsWithChildren) => (
    <Provider store={store}>{children}</Provider>
  );
  const reset = renderHook(() => useResetPassword(), { wrapper }).result.current;
  return { store, reset };
};

describe('useResetPassword', () => {
  it('posts the link values with the new password and drops a session of this browser', async () => {
    let body: unknown;
    server.use(
      http.post(URL, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { store, reset } = setup();

    expect(await reset('user-1', 'the-token', 'a brand new login passphrase')).toEqual({
      status: 'reset',
    });
    expect(body).toEqual({
      userId: 'user-1',
      token: 'the-token',
      newPassword: 'a brand new login passphrase',
    });
    expect(store.getState().auth.status).toBe('signedOut');
  });

  it('asks for a new link when the token or user is not valid', async () => {
    server.use(
      http.post(URL, () =>
        HttpResponse.json(
          { isValid: false, errors: { '': ['This link is not valid.'] } },
          { status: 400 },
        ),
      ),
    );
    const { store, reset } = setup();

    expect(await reset('user-1', 'bad', 'a brand new login passphrase')).toEqual({
      status: 'invalidLink',
    });
    expect(store.getState().auth.status).toBe('signedIn');
  });

  it('shows the server message when the new password is refused', async () => {
    server.use(
      http.post(URL, () =>
        HttpResponse.json(
          { isValid: false, errors: { NewPassword: ['This password appeared in a data breach.'] } },
          { status: 400 },
        ),
      ),
    );

    expect(await setup().reset('user-1', 'token', 'a brand new login passphrase')).toEqual({
      status: 'rejected',
      message: 'This password appeared in a data breach.',
    });
  });

  it('reports rate limiting and other failures', async () => {
    server.use(http.post(URL, () => HttpResponse.json({}, { status: 429 }), { once: true }));
    expect(await setup().reset('u', 't', 'a brand new login passphrase')).toEqual({
      status: 'tooManyRequests',
    });

    server.use(http.post(URL, () => HttpResponse.error(), { once: true }));
    expect(await setup().reset('u', 't', 'a brand new login passphrase')).toEqual({
      status: 'failed',
    });
  });
});
