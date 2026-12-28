import { renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { describe, expect, it } from 'vitest';

import { setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import { useForgotPassword } from '../useForgotPassword';

const URL = `${MOCK_BASE_URL}/auth/forgot-password`;

const setup = () => {
  const store = setupStore({ auth: { status: 'signedOut' } });
  const wrapper = ({ children }: PropsWithChildren) => (
    <Provider store={store}>{children}</Provider>
  );
  return renderHook(() => useForgotPassword(), { wrapper }).result.current;
};

describe('useForgotPassword', () => {
  it('posts the email and says "sent"', async () => {
    let body: unknown;
    server.use(
      http.post(URL, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 202 });
      }),
    );

    expect(await setup()('ana@example.com')).toEqual({ status: 'sent' });
    expect(body).toEqual({ email: 'ana@example.com' });
  });

  it('reports rate limiting', async () => {
    server.use(http.post(URL, () => HttpResponse.json({}, { status: 429 })));

    expect(await setup()('ana@example.com')).toEqual({ status: 'tooManyRequests' });
  });

  it.each([
    ['a server error', () => HttpResponse.json({}, { status: 500 })],
    ['a network error', () => HttpResponse.error()],
  ])('reports a failure on %s', async (_, resolver) => {
    server.use(http.post(URL, resolver));

    expect(await setup()('ana@example.com')).toEqual({ status: 'failed' });
  });
});
