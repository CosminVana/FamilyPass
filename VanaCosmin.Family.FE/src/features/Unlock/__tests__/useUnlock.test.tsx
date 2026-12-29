import { renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import {
  getLoginPassword,
  hasPendingUnlock,
  rememberLoginPassword,
} from '~/security/sessionSecrets';
import { setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { createServerAccount, serveAccount, type ServerAccount } from '~/test/account';
import { server } from '~/test/server';

import { cancelUnlock, continueUnlock, pendingUnlockConflictsWith } from '../pendingUnlock';
import { useUnlock } from '../useUnlock';

vi.mock('~/crypto/kdf', async (importOriginal) =>
  (await import('~/test/lowCostKdf')).mockKdfModule(await importOriginal()),
);

let account: ServerAccount;

beforeAll(async () => {
  account = await createServerAccount();
});

afterEach(() => {
  keyRing.lock();
});

const setup = () => {
  const store = setupStore({ auth: { status: 'signedIn' } });
  const wrapper = ({ children }: PropsWithChildren) => (
    <Provider store={store}>{children}</Provider>
  );
  return renderHook(() => useUnlock(), { wrapper }).result.current;
};

describe('useUnlock', () => {
  it('unlocks with the master password, loads the personal vault key and forgets the login password', async () => {
    serveAccount(account);
    rememberLoginPassword(account.loginPassword);
    const unlock = setup();

    const outcome = await unlock(account.masterPassword);

    expect(outcome).toEqual({ status: 'unlocked' });
    expect(keyRing.isUnlocked()).toBe(true);
    expect(keyRing.hasVaultKey(account.vaultId, 1)).toBe(true);
    expect(getLoginPassword()).toBeUndefined();
  });

  it('unlocks after a reload too, when there is no login password to compare with', async () => {
    serveAccount(account);

    expect(await setup()(account.masterPassword)).toEqual({ status: 'unlocked' });
  });

  it('sends nothing derived from the master password', async () => {
    serveAccount(account);
    const requests: Request[] = [];
    server.events.on('request:start', ({ request }) => requests.push(request.clone()));
    const unlock = setup();

    await unlock(account.masterPassword);

    const apiRequests = requests.filter((r) => r.url.startsWith(MOCK_BASE_URL));
    expect(apiRequests.map((r) => `${r.method} ${new URL(r.url).pathname}`).sort()).toEqual([
      'GET /api/account/keys',
      'GET /api/vaults',
    ]);
    for (const request of apiRequests) {
      expect(request.url).not.toContain('?');
      expect(request.headers.has('X-Auth-Key')).toBe(false);
      expect(await request.text()).toBe('');
      const headers = [...request.headers.values()].join('\n');
      expect(headers).not.toContain(account.masterPassword);
      expect(headers).not.toContain(account.authKey);
    }
    server.events.removeAllListeners();
  });

  it.each([
    ['the same as', 'harbor-maple-quartz-seventy'],
    [
      'the same ignoring case and trailing digits or symbols as',
      'Harbor-Maple-Quartz-Seventy-2024!',
    ],
  ])(
    'holds the unlock back when the master password is %s the login password',
    async (_, login) => {
      serveAccount(account);
      rememberLoginPassword(login);
      const unlock = setup();

      const outcome = await unlock(account.masterPassword);

      expect(outcome).toEqual({ status: 'passwordReuse' });
      expect(keyRing.isUnlocked()).toBe(false);
      expect(hasPendingUnlock()).toBe(true);
      expect(getLoginPassword()).toBe(login);
    },
  );

  it('lets the change password page compare a candidate login password with the master password that opened the held-back account', async () => {
    serveAccount(account);
    rememberLoginPassword(account.masterPassword);
    await setup()(account.masterPassword);

    expect(pendingUnlockConflictsWith(account.masterPassword)).toBe(true);
    expect(pendingUnlockConflictsWith(`${account.masterPassword.toUpperCase()}-2025!`)).toBe(true);
    expect(pendingUnlockConflictsWith('an unrelated login passphrase')).toBe(false);
    cancelUnlock();
    expect(pendingUnlockConflictsWith(account.masterPassword)).toBe(false);
  });
  it('opens the held-back unlock once it is continued, and forgets the login password', async () => {
    serveAccount(account);
    rememberLoginPassword(account.masterPassword);
    await setup()(account.masterPassword);

    expect(continueUnlock()).toBe(true);

    expect(keyRing.isUnlocked()).toBe(true);
    expect(keyRing.hasVaultKey(account.vaultId, 1)).toBe(true);
    expect(getLoginPassword()).toBeUndefined();
    expect(hasPendingUnlock()).toBe(false);
    expect(continueUnlock()).toBe(false);
  });

  it('wipes the held-back unlock when it is cancelled', async () => {
    serveAccount(account);
    rememberLoginPassword(account.masterPassword);
    await setup()(account.masterPassword);

    cancelUnlock();

    expect(hasPendingUnlock()).toBe(false);
    expect(continueUnlock()).toBe(false);
    expect(keyRing.isUnlocked()).toBe(false);
  });

  it('reports a wrong master password and keeps the login password for the next try', async () => {
    serveAccount(account);
    rememberLoginPassword(account.loginPassword);

    const outcome = await setup()('not the master password');

    expect(outcome).toEqual({ status: 'wrongPassword' });
    expect(keyRing.isUnlocked()).toBe(false);
    expect(getLoginPassword()).toBe(account.loginPassword);
  });

  it('refuses KDF parameters outside the built-in range', async () => {
    serveAccount(account);
    server.use(
      http.get(`${MOCK_BASE_URL}/account/keys`, () =>
        HttpResponse.json({ ...account.keys, kdfMemoryKiB: 1024 }),
      ),
    );

    expect(await setup()(account.masterPassword)).toEqual({
      status: 'refused',
      reason: 'kdfOutOfRange',
    });
    expect(keyRing.isUnlocked()).toBe(false);
  });

  it('refuses an account without its personal vault', async () => {
    serveAccount(account);
    server.use(http.get(`${MOCK_BASE_URL}/vaults`, () => HttpResponse.json([])));

    expect(await setup()(account.masterPassword)).toEqual({
      status: 'refused',
      reason: 'personalVaultMissing',
    });
  });

  it.each([
    ['the key bundle', 'account/keys'],
    ['the vault list', 'vaults'],
  ])('fails without deriving anything when %s cannot be loaded', async (_, path) => {
    serveAccount(account);
    server.use(http.get(`${MOCK_BASE_URL}/${path}`, () => new HttpResponse(null, { status: 500 })));

    expect(await setup()(account.masterPassword)).toEqual({ status: 'failed' });
    expect(keyRing.isUnlocked()).toBe(false);
  });
});
