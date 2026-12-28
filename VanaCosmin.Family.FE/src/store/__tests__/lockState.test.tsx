import { renderHook } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import { useUnlock } from '~/features/Unlock';
import { rememberLoginPassword } from '~/security/sessionSecrets';
import { setupStore } from '~/store';
import { createServerAccount, serveAccount, type ServerAccount } from '~/test/account';

vi.mock('~/crypto/kdf', async (importOriginal) =>
  (await import('~/test/lowCostKdf')).mockKdfModule(await importOriginal()),
);

let account: ServerAccount;

beforeAll(async () => {
  account = await createServerAccount();
});

afterEach(() => keyRing.lock());

describe('Redux state around unlock and lock', () => {
  it('holds no keys, passwords or decrypted vault data, and nothing more after locking', async () => {
    serveAccount(account);
    rememberLoginPassword(account.loginPassword);
    const store = setupStore({ auth: { status: 'signedIn' } });
    const wrapper = ({ children }: PropsWithChildren) => (
      <Provider store={store}>{children}</Provider>
    );
    const unlock = renderHook(() => useUnlock(), { wrapper }).result.current;

    expect(await unlock(account.masterPassword)).toEqual({ status: 'unlocked' });
    const unlocked = JSON.stringify(store.getState());
    keyRing.lock();
    const locked = JSON.stringify(store.getState());

    for (const state of [unlocked, locked]) {
      expect(state).not.toContain(account.masterPassword);
      expect(state).not.toContain(account.loginPassword);
      expect(state).not.toContain(account.authKey);
      expect(state).not.toContain('My vault');
      expect(state).not.toContain('"colour"');
    }
    expect(Object.keys(store.getState()).sort()).toEqual(['api', 'auth']);
    expect(store.getState().auth).toEqual({ status: 'signedIn' });
    expect(keyRing.isUnlocked()).toBe(false);
  });
});
