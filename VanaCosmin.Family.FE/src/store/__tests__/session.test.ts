import { afterEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { endSession, getAccessToken, setAccessToken, setupStore, startSession } from '~/store';
import { resetAuth } from '~/store/auth';
import { unlockTestKeyRing } from '~/test/crypto';

describe('auth session', () => {
  afterEach(() => setAccessToken(null));

  it('keeps the access token in memory only: not in Redux, not in browser storage', () => {
    const store = setupStore();
    localStorage.clear();
    sessionStorage.clear();

    store.dispatch(startSession('secret-access-token'));

    expect(getAccessToken()).toBe('secret-access-token');
    expect(store.getState().auth).toEqual({ status: 'signedIn' });
    expect(JSON.stringify(store.getState())).not.toContain('secret-access-token');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).not.toContain('secret-access-token');
  });

  it('forgets the token on sign out', () => {
    const store = setupStore();
    store.dispatch(startSession('secret-access-token'));

    store.dispatch(endSession());

    expect(getAccessToken()).toBeNull();
    expect(store.getState().auth.status).toBe('signedOut');
  });

  it.each([
    ['signing out', endSession()],
    ['an expired session', resetAuth()],
  ])('%s also locks the key ring', async (_, action) => {
    const store = setupStore();
    store.dispatch(startSession('secret-access-token'));
    await unlockTestKeyRing();

    store.dispatch(action);

    expect(keyRing.isUnlocked()).toBe(false);
  });
});
