import type { BaseQueryApi } from '@reduxjs/toolkit/query';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { deriveAuthKey, fromBase64, initSodium, keyRing, toBase64 } from '~/crypto';
import { getAccessToken, isStepUpPending, setAccessToken, settleStepUp, setupStore } from '~/store';
import { mockAuth, mockStepUpToken } from '~/test/__mocks__/authUserMock';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { makeTestAccount, unlockTestKeyRing } from '~/test/crypto';
import { server } from '~/test/server';

import { baseQueryWithReauth, LOCKED_ERROR, requiresAuthKey } from '../baseQuery';

const NEW_TOKEN = 'new-access-token';

const mockApi = (refreshSucceeds = true) => {
  const calls = { refresh: 0, protected: [] as string[], refreshHeaders: [] as Headers[] };

  server.use(
    http.post(`${MOCK_BASE_URL}/auth/refresh`, async ({ request }) => {
      calls.refresh += 1;
      calls.refreshHeaders.push(request.headers);
      await new Promise((resolve) => setTimeout(resolve, 50));
      return refreshSucceeds
        ? HttpResponse.json(mockAuth({ accessToken: NEW_TOKEN }))
        : HttpResponse.json({ isValid: false }, { status: 401 });
    }),
    http.get(`${MOCK_BASE_URL}/protected/:name`, ({ request, params }) => {
      calls.protected.push(`${params.name as string}:${request.headers.get('Authorization')}`);
      return request.headers.get('Authorization') === `Bearer ${NEW_TOKEN}`
        ? HttpResponse.json({ name: params.name })
        : new HttpResponse(null, { status: 401 });
    }),
  );

  return calls;
};

const queryApi = (store: ReturnType<typeof setupStore>): BaseQueryApi => ({
  signal: new AbortController().signal,
  abort: () => undefined,
  dispatch: store.dispatch,
  getState: () => store.getState(),
  extra: undefined,
  endpoint: 'test',
  type: 'query',
});

describe('baseQueryWithReauth', () => {
  afterEach(() => setAccessToken(null));

  it('refreshes once on 401 and retries with the new token', async () => {
    const calls = mockApi();
    const store = setupStore({ auth: { status: 'signedIn' } });
    setAccessToken('expired-token');

    const result = await baseQueryWithReauth('/protected/a', queryApi(store), {});

    expect(result.data).toEqual({ name: 'a' });
    expect(calls.refresh).toBe(1);
    expect(calls.protected).toEqual(['a:Bearer expired-token', `a:Bearer ${NEW_TOKEN}`]);
    expect(calls.refreshHeaders[0].get('X-Requested-With')).toBe('XMLHttpRequest');
    expect(getAccessToken()).toBe(NEW_TOKEN);
  });

  it('shares one refresh between concurrent 401s', async () => {
    const calls = mockApi();
    const store = setupStore({ auth: { status: 'signedIn' } });
    setAccessToken('expired-token');

    const results = await Promise.all(
      ['a', 'b', 'c'].map(async (name) =>
        baseQueryWithReauth(`/protected/${name}`, queryApi(store), {}),
      ),
    );

    expect(results.map((r) => r.data)).toEqual([{ name: 'a' }, { name: 'b' }, { name: 'c' }]);
    expect(calls.refresh).toBe(1);
  });

  it('signs out when the refresh fails', async () => {
    mockApi(false);
    const store = setupStore({ auth: { status: 'signedIn' } });
    setAccessToken('expired-token');

    const result = await baseQueryWithReauth('/protected/a', queryApi(store), {});

    expect(result.error?.status).toBe(401);
    expect(store.getState().auth.status).toBe('signedOut');
    expect(getAccessToken()).toBeNull();
  });

  it('does not try to refresh after a failing auth endpoint', async () => {
    const calls = mockApi();
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/login`, () => new HttpResponse(null, { status: 401 })),
    );
    const store = setupStore({ auth: { status: 'signedOut' } });

    await baseQueryWithReauth(
      { url: '/auth/login', method: 'POST', body: {} },
      queryApi(store),
      {},
    );

    expect(calls.refresh).toBe(0);
  });

  it('retries the refresh once after a 409 (another tab rotated the cookie)', async () => {
    let attempts = 0;
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/refresh`, () => {
        attempts += 1;
        return attempts === 1
          ? HttpResponse.json({ isValid: false }, { status: 409 })
          : HttpResponse.json(mockAuth({ accessToken: NEW_TOKEN }));
      }),
      http.get(`${MOCK_BASE_URL}/protected/:name`, ({ request }) =>
        request.headers.get('Authorization') === `Bearer ${NEW_TOKEN}`
          ? HttpResponse.json({ ok: true })
          : new HttpResponse(null, { status: 401 }),
      ),
    );
    const store = setupStore({ auth: { status: 'signedIn' } });
    setAccessToken('expired-token');

    const result = await baseQueryWithReauth('/protected/a', queryApi(store), {});

    expect(result.data).toEqual({ ok: true });
    expect(attempts).toBe(2);
  });
});

describe('auth key', () => {
  beforeAll(initSodium);

  afterEach(() => {
    keyRing.lock();
    setAccessToken(null);
  });

  const mockEcho = () => {
    const seen: { method: string; path: string; authKey: string | null }[] = [];
    const record = ({ request }: { request: Request }) => {
      seen.push({
        method: request.method,
        path: new URL(request.url).pathname,
        authKey: request.headers.get('X-Auth-Key'),
      });
      return HttpResponse.json({ ok: true });
    };
    server.use(
      http.all(`${MOCK_BASE_URL}/echo/*`, record),
      http.all(`${MOCK_BASE_URL}/auth/*`, record),
    );
    return seen;
  };

  const send = (store: ReturnType<typeof setupStore>, url: string, method = 'GET') =>
    baseQueryWithReauth(
      { url, method, body: method === 'GET' ? undefined : {} },
      queryApi(store),
      {},
    );

  it.each([
    ['POST', '/vaults', true],
    ['PUT', '/vaults/1/metadata', true],
    ['PATCH', '/items/1', true],
    ['DELETE', '/vaults/1', true],
    ['POST', '/account/keys/rotate?x=1', true],
    ['DELETE', '/account/sessions/1', true],
    ['DELETE', '/account/sessions?except=current', true],
    ['PUT', '/account/contacts', true],
    ['POST', '/account/activity', true],
    ['GET', '/users/lookup?email=a@example.com', false],
    ['GET', '/vaults', false],
    ['GET', '/account/keys', false],
    ['POST', '/auth/register', false],
    ['POST', '/auth/login', false],
    ['POST', '/auth/refresh', false],
    ['POST', '/auth/logout', false],
    ['POST', '/auth/forgot-password', false],
    ['POST', '/auth/confirm-email', false],
    ['POST', '/auth/confirm-email/resend', false],
    ['PUT', '/account/password', false],
    ['DELETE', '/account', false],
  ])('%s %s needs the auth key: %s', (method, url, needed) => {
    expect(requiresAuthKey({ url, method })).toBe(needed);
  });

  it('treats a bare string as a GET', () => {
    expect(requiresAuthKey('/vaults')).toBe(false);
  });

  it('adds the auth key to changes, and only to changes', async () => {
    await unlockTestKeyRing();
    const seen = mockEcho();
    const store = setupStore({ auth: { status: 'signedIn' } });
    setAccessToken('token');

    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'GET'])
      await send(store, '/echo/thing', method);

    const header = toBase64(deriveAuthKey(makeTestAccount().accountKey));
    expect(seen.map((r) => [r.method, r.authKey])).toEqual([
      ['POST', header],
      ['PUT', header],
      ['PATCH', header],
      ['DELETE', header],
      ['GET', null],
    ]);
    expect(fromBase64(header)).toHaveLength(32);
  });

  it('does not add it to the allow-listed auth endpoints', async () => {
    await unlockTestKeyRing();
    const seen = mockEcho();
    const store = setupStore({ auth: { status: 'signedIn' } });

    await send(store, '/auth/login', 'POST');
    await send(store, '/auth/logout', 'POST');

    expect(seen.map((r) => r.authKey)).toEqual([null, null]);
  });

  it('sends nothing while the key ring is locked', async () => {
    const seen = mockEcho();
    const store = setupStore({ auth: { status: 'signedIn' } });

    const result = await send(store, '/echo/thing', 'POST');

    expect(result.error).toEqual({ status: 'CUSTOM_ERROR', error: LOCKED_ERROR });
    expect(seen).toEqual([]);
  });

  it('still sends allow-listed changes and reads while locked', async () => {
    const seen = mockEcho();
    const store = setupStore({ auth: { status: 'signedIn' } });

    await send(store, '/auth/logout', 'POST');
    await send(store, '/echo/thing', 'GET');

    expect(seen).toHaveLength(2);
  });

  it('adds the key again when a change is retried after a token refresh', async () => {
    await unlockTestKeyRing();
    const attempts: (string | null)[] = [];
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/refresh`, () =>
        HttpResponse.json(mockAuth({ accessToken: NEW_TOKEN })),
      ),
      http.post(`${MOCK_BASE_URL}/echo/thing`, ({ request }) => {
        attempts.push(request.headers.get('X-Auth-Key'));
        return request.headers.get('Authorization') === `Bearer ${NEW_TOKEN}`
          ? HttpResponse.json({ ok: true })
          : new HttpResponse(null, { status: 401 });
      }),
    );
    const store = setupStore({ auth: { status: 'signedIn' } });
    setAccessToken('expired-token');

    const result = await send(store, '/echo/thing', 'POST');

    expect(result.data).toEqual({ ok: true });
    expect(attempts).toHaveLength(2);
    expect(attempts[0]).not.toBeNull();
    expect(attempts[1]).toBe(attempts[0]);
  });

  it('does not retry a change whose key ring was locked during the refresh', async () => {
    await unlockTestKeyRing();
    const attempts: number[] = [];
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/refresh`, () => {
        keyRing.lock();
        return HttpResponse.json(mockAuth({ accessToken: NEW_TOKEN }));
      }),
      http.post(`${MOCK_BASE_URL}/echo/thing`, () => {
        attempts.push(1);
        return new HttpResponse(null, { status: 401 });
      }),
    );
    const store = setupStore({ auth: { status: 'signedIn' } });
    setAccessToken('expired-token');

    const result = await send(store, '/echo/thing', 'POST');

    expect(result.error).toEqual({ status: 'CUSTOM_ERROR', error: LOCKED_ERROR });
    expect(attempts).toHaveLength(1);
  });

  it('locks the vault and records why when the API refuses the auth key', async () => {
    await unlockTestKeyRing();
    server.use(
      http.post(`${MOCK_BASE_URL}/echo/thing`, () =>
        HttpResponse.json(
          { isValid: false, errors: { AuthKey: ['This change needs your master password.'] } },
          { status: 403 },
        ),
      ),
    );
    const store = setupStore({ auth: { status: 'signedIn' } });

    const result = await send(store, '/echo/thing', 'POST');

    expect(result.error?.status).toBe(403);
    expect(keyRing.isUnlocked()).toBe(false);
    expect(store.getState().auth).toEqual({ status: 'signedIn', notice: 'authKeyRejected' });
  });

  it('leaves other 403 responses alone', async () => {
    await unlockTestKeyRing();
    server.use(
      http.post(`${MOCK_BASE_URL}/echo/thing`, () =>
        HttpResponse.json({ isValid: false, errors: { '': ['Not allowed.'] } }, { status: 403 }),
      ),
    );
    const store = setupStore({ auth: { status: 'signedIn' } });

    await send(store, '/echo/thing', 'POST');

    expect(keyRing.isUnlocked()).toBe(true);
    expect(store.getState().auth).toEqual({ status: 'signedIn' });
  });
});

describe('step-up authentication', () => {
  const STEPPED_UP_TOKEN = mockStepUpToken();

  afterEach(() => {
    settleStepUp(false);
    setAccessToken(null);
  });

  const mockSensitive = () => {
    const attempts: (string | null)[] = [];
    server.use(
      http.get(`${MOCK_BASE_URL}/sensitive`, ({ request }) => {
        const authorization = request.headers.get('Authorization');
        attempts.push(authorization);
        return authorization === `Bearer ${STEPPED_UP_TOKEN}`
          ? HttpResponse.json({ ok: true })
          : HttpResponse.json(
              { isValid: false, errors: { StepUpRequired: ['Confirm your login password.'] } },
              { status: 403 },
            );
      }),
    );
    return attempts;
  };

  const ask = (store: ReturnType<typeof setupStore>) =>
    baseQueryWithReauth('/sensitive', queryApi(store), {});

  it('opens the step-up dialog and retries once with the new token after the user confirms', async () => {
    const attempts = mockSensitive();
    const store = setupStore({ auth: { status: 'signedIn' } });
    setAccessToken('plain-token');

    const result = ask(store);
    await vi.waitFor(() => expect(isStepUpPending()).toBe(true));
    setAccessToken(STEPPED_UP_TOKEN);
    settleStepUp(true);

    expect((await result).data).toEqual({ ok: true });
    expect(attempts).toEqual(['Bearer plain-token', `Bearer ${STEPPED_UP_TOKEN}`]);
  });

  it('returns the refusal without retrying when the user cancels', async () => {
    const attempts = mockSensitive();
    const store = setupStore({ auth: { status: 'signedIn' } });
    setAccessToken('plain-token');

    const result = ask(store);
    await vi.waitFor(() => expect(isStepUpPending()).toBe(true));
    settleStepUp(false);

    expect((await result).error?.status).toBe(403);
    expect(attempts).toHaveLength(1);
  });

  it('asks only once even if the retry is refused again', async () => {
    const attempts: number[] = [];
    server.use(
      http.get(`${MOCK_BASE_URL}/sensitive`, () => {
        attempts.push(1);
        return HttpResponse.json(
          { isValid: false, errors: { StepUpRequired: ['Confirm your login password.'] } },
          { status: 403 },
        );
      }),
    );
    const store = setupStore({ auth: { status: 'signedIn' } });

    const result = ask(store);
    await vi.waitFor(() => expect(isStepUpPending()).toBe(true));
    settleStepUp(true);

    expect((await result).error?.status).toBe(403);
    expect(attempts).toHaveLength(2);
    expect(isStepUpPending()).toBe(false);
  });

  it('prompts once for concurrent refused requests and retries all of them', async () => {
    const attempts = mockSensitive();
    const store = setupStore({ auth: { status: 'signedIn' } });
    setAccessToken('plain-token');

    const results = Promise.all([ask(store), ask(store)]);
    await vi.waitFor(() => expect(attempts).toHaveLength(2));
    await vi.waitFor(() => expect(isStepUpPending()).toBe(true));
    setAccessToken(STEPPED_UP_TOKEN);
    settleStepUp(true);

    expect((await results).map((r) => r.data)).toEqual([{ ok: true }, { ok: true }]);
    expect(attempts).toHaveLength(4);
  });

  it('leaves other 403 responses alone', async () => {
    server.use(
      http.get(`${MOCK_BASE_URL}/sensitive`, () =>
        HttpResponse.json({ isValid: false, errors: { '': ['Not allowed.'] } }, { status: 403 }),
      ),
    );
    const store = setupStore({ auth: { status: 'signedIn' } });

    const result = await ask(store);

    expect(result.error?.status).toBe(403);
    expect(isStepUpPending()).toBe(false);
  });

  it('refreshes an expired access token for the step-up call itself', async () => {
    const calls = mockApi();
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/step-up`, ({ request }) =>
        request.headers.get('Authorization') === `Bearer ${NEW_TOKEN}`
          ? HttpResponse.json(mockAuth({ accessToken: STEPPED_UP_TOKEN }))
          : new HttpResponse(null, { status: 401 }),
      ),
    );
    const store = setupStore({ auth: { status: 'signedIn' } });
    setAccessToken('expired-token');

    const result = await baseQueryWithReauth(
      { url: '/auth/step-up', method: 'POST', body: { password: 'x' } },
      queryApi(store),
      {},
    );

    expect(result.data).toMatchObject({ accessToken: STEPPED_UP_TOKEN });
    expect(calls.refresh).toBe(1);
  });
});
