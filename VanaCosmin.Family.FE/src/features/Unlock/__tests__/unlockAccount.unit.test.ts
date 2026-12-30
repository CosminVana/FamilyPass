import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  hasPendingUnlock,
  rememberLoginPassword,
  wipeSessionSecrets,
} from '~/security/sessionSecrets';
import { type AccountKeysResponse, setupStore, startSession, watchSession } from '~/store';
import { resetAuth } from '~/store/auth';

import { type PreparedUnlock, UnlockError } from '../prepareUnlock';
import { unlockAccount } from '../unlockAccount';

const prepare = vi.hoisted(() => vi.fn());
vi.mock('../prepareUnlock', async () => ({
  ...(await vi.importActual<typeof import('../unlockError')>('../unlockError')),
  prepareUnlock: prepare,
}));

const KEYS = {} as AccountKeysResponse;
const commit = vi.fn();
const discard = vi.fn();
const prepared: PreparedUnlock = { userId: 'u', commit, discard };

beforeEach(() => {
  commit.mockClear();
  discard.mockClear();
  prepare.mockReset().mockResolvedValue(prepared);
});
afterEach(() => wipeSessionSecrets());

describe('unlockAccount', () => {
  it('opens the key ring with the prepared keys', async () => {
    expect(await unlockAccount('master', KEYS, [], watchSession())).toEqual({ status: 'unlocked' });
    expect(commit).toHaveBeenCalledOnce();
    expect(discard).not.toHaveBeenCalled();
  });

  it.each([
    ['', undefined],
    [' and the passwords are the same', 'master'],
  ])('throws the keys away when the user signed out meanwhile%s', async (_, loginPassword) => {
    const store = setupStore();
    store.dispatch(startSession('token'));
    const stillSignedIn = watchSession();
    prepare.mockImplementation(() => {
      store.dispatch(resetAuth());
      if (loginPassword) rememberLoginPassword(loginPassword);
      return Promise.resolve(prepared);
    });

    const outcome = await unlockAccount('master', KEYS, [], stillSignedIn);

    expect(outcome).toEqual({ status: 'failed' });
    expect(commit).not.toHaveBeenCalled();
    expect(discard).toHaveBeenCalledOnce();
    expect(hasPendingUnlock()).toBe(false);
  });

  it('holds the keys back while the login password is the same', async () => {
    rememberLoginPassword('master');

    expect(await unlockAccount('master', KEYS, [], watchSession())).toEqual({
      status: 'passwordReuse',
    });
    expect(commit).not.toHaveBeenCalled();
    expect(hasPendingUnlock()).toBe(true);
  });

  it('tells a wrong password from a refused account', async () => {
    prepare.mockRejectedValueOnce(new UnlockError('wrongPassword'));
    expect(await unlockAccount('x', KEYS, [], watchSession())).toEqual({ status: 'wrongPassword' });

    prepare.mockRejectedValueOnce(new UnlockError('integrity'));
    expect(await unlockAccount('x', KEYS, [], watchSession())).toEqual({
      status: 'refused',
      reason: 'integrity',
    });

    prepare.mockRejectedValueOnce(new Error('worker'));
    expect(await unlockAccount('x', KEYS, [], watchSession())).toEqual({ status: 'failed' });
  });
});
