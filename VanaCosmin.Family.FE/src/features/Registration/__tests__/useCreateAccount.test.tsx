import { renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { initSodium, keyRing } from '~/crypto';
import { getAccessToken, setAccessToken, setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import type { RegistrationSecrets } from '../buildRegistration';
import { useCreateAccount } from '../useCreateAccount';

vi.mock('~/crypto/kdf', async (importOriginal) =>
  (await import('~/test/lowCostKdf')).mockKdfModule(await importOriginal()),
);

const generated = vi.hoisted((): RegistrationSecrets[] => []);
vi.mock('~/features/Registration/buildRegistration', async (importOriginal) => {
  const original = await importOriginal<typeof import('../buildRegistration')>();
  return {
    ...original,
    buildRegistration: async (...args: Parameters<typeof original.buildRegistration>) => {
      const registration = await original.buildRegistration(...args);
      generated.push(registration.secrets);
      return registration;
    },
  };
});

await initSodium();

const values = {
  email: 'ana@example.com',
  loginPassword: 'lantern-harbor-7',
  masterPassword: 'Velvet-Comet-Juniper-41',
};

const isWiped = (secrets: RegistrationSecrets) =>
  [secrets.accountKey, secrets.encPrivateKey, secrets.sigSeed, secrets.vaultKey].every((key) =>
    key.every((byte) => byte === 0),
  );

const setup = () => {
  const store = setupStore({ auth: { status: 'signedOut' } });
  const wrapper = ({ children }: PropsWithChildren) => (
    <Provider store={store}>{children}</Provider>
  );
  const { result } = renderHook(() => useCreateAccount(), { wrapper });
  return { store, createAccount: result.current };
};

afterEach(() => {
  keyRing.lock();
  setAccessToken(null);
  generated.length = 0;
});

describe('useCreateAccount', () => {
  it('registers, wipes the new keys and does not sign in (the email must be confirmed first)', async () => {
    let loginCalled = false;
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/register`, () => new HttpResponse(null, { status: 200 })),
      http.post(`${MOCK_BASE_URL}/auth/login`, () => {
        loginCalled = true;
        return HttpResponse.json({ accessToken: 'new-token', expiresIn: 600, tokenType: 'Bearer' });
      }),
    );
    const { store, createAccount } = setup();

    const result = await createAccount(values);

    expect(result).toEqual({ status: 'registered' });
    expect(loginCalled).toBe(false);
    expect(store.getState().auth.status).toBe('signedOut');
    expect(getAccessToken()).toBeNull();
    expect(keyRing.isUnlocked()).toBe(false);
    expect(isWiped(generated[0])).toBe(true);
  });

  it('sends no master password, MK or AK', async () => {
    let raw = '';
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/register`, async ({ request }) => {
        raw = await request.text();
        return new HttpResponse(null, { status: 200 });
      }),
    );
    const { createAccount } = setup();

    await createAccount(values);

    expect(raw).not.toBe('');
    expect(raw).not.toContain(values.masterPassword);
    expect(Object.keys(JSON.parse(raw) as object).sort()).toEqual([
      'authKey',
      'email',
      'keyBundle',
      'loginPassword',
    ]);
  });

  it('reports a rejected login password and discards the keys', async () => {
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/register`, () =>
        HttpResponse.json(
          { isValid: false, errors: { LoginPassword: ['Found in a data breach.'] } },
          { status: 400 },
        ),
      ),
    );
    const { store, createAccount } = setup();

    const result = await createAccount(values);

    expect(result).toEqual({ status: 'loginPasswordRejected', message: 'Found in a data breach.' });
    expect(isWiped(generated[0])).toBe(true);
    expect(keyRing.isUnlocked()).toBe(false);
    expect(store.getState().auth.status).toBe('signedOut');
  });

  it.each([
    ['a server error', () => new HttpResponse(null, { status: 500 })],
    ['a network error', () => HttpResponse.error()],
    [
      'another validation error',
      () => HttpResponse.json({ isValid: false, errors: { '': ['Nope'] } }, { status: 400 }),
    ],
  ])('fails on %s, discards the keys and generates new ones on retry', async (_, respond) => {
    server.use(http.post(`${MOCK_BASE_URL}/auth/register`, respond));
    const { createAccount } = setup();

    expect(await createAccount(values)).toEqual({ status: 'failed' });
    server.resetHandlers();
    expect(await createAccount(values)).toEqual({ status: 'registered' });

    expect(isWiped(generated[0])).toBe(true);
    expect(generated[1].userId).not.toBe(generated[0].userId);
  });
});
