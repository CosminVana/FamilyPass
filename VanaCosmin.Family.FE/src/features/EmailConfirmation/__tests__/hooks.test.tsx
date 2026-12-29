import { renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { describe, expect, it } from 'vitest';

import { setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import { useConfirmEmail } from '../useConfirmEmail';
import { useResendConfirmation } from '../useResendConfirmation';

const CONFIRM_URL = `${MOCK_BASE_URL}/auth/confirm-email`;
const RESEND_URL = `${MOCK_BASE_URL}/auth/confirm-email/resend`;

const wrapper = ({ children }: PropsWithChildren) => (
  <Provider store={setupStore({ auth: { status: 'signedOut' } })}>{children}</Provider>
);

describe('useConfirmEmail', () => {
  const setup = () => renderHook(() => useConfirmEmail(), { wrapper }).result.current;

  it('posts the link values and says "confirmed"', async () => {
    let body: unknown;
    server.use(
      http.post(CONFIRM_URL, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );

    expect(await setup()({ userId: 'user-1', token: 'a+b/c==', loginPassword: 'secret' })).toEqual({
      status: 'confirmed',
    });
    expect(body).toEqual({ userId: 'user-1', token: 'a+b/c==', loginPassword: 'secret' });
  });

  it('reports an invalid or expired link', async () => {
    server.use(
      http.post(CONFIRM_URL, () =>
        HttpResponse.json(
          { isValid: false, errors: { '': ['This link is not valid'] } },
          { status: 400 },
        ),
      ),
    );

    expect(await setup()({ userId: 'user-1', token: 'token', loginPassword: 'secret' })).toEqual({
      status: 'invalidLink',
    });
  });

  it('reports rate limiting', async () => {
    server.use(http.post(CONFIRM_URL, () => new HttpResponse(null, { status: 429 })));

    expect(await setup()({ userId: 'user-1', token: 'token', loginPassword: 'secret' })).toEqual({
      status: 'tooManyRequests',
    });
  });

  it.each([
    ['a server error', () => new HttpResponse(null, { status: 500 })],
    ['a network error', () => HttpResponse.error()],
  ])('reports a failure on %s', async (_, resolver) => {
    server.use(http.post(CONFIRM_URL, resolver));

    expect(await setup()({ userId: 'user-1', token: 'token', loginPassword: 'secret' })).toEqual({
      status: 'failed',
    });
  });
});

describe('useResendConfirmation', () => {
  const setup = () => renderHook(() => useResendConfirmation(), { wrapper }).result.current;

  it('posts the email and says "sent"', async () => {
    let body: unknown;
    server.use(
      http.post(RESEND_URL, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 202 });
      }),
    );

    expect(await setup()('ana@example.com')).toEqual({ status: 'sent' });
    expect(body).toEqual({ email: 'ana@example.com' });
  });

  it('reports the API 60 second limit', async () => {
    server.use(http.post(RESEND_URL, () => new HttpResponse(null, { status: 429 })));

    expect(await setup()('ana@example.com')).toEqual({ status: 'tooManyRequests' });
  });

  it('reports a failure', async () => {
    server.use(http.post(RESEND_URL, () => HttpResponse.error()));

    expect(await setup()('ana@example.com')).toEqual({ status: 'failed' });
  });
});
