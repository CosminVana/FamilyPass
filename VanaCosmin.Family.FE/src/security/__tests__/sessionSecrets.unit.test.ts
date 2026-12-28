import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  discardPendingUnlock,
  forgetLoginPassword,
  getLoginPassword,
  hasPendingUnlock,
  holdPendingUnlock,
  rememberLoginPassword,
  takePendingUnlock,
  wipeSessionSecrets,
} from '../sessionSecrets';

const pendingUnlock = () => ({ commit: vi.fn(), discard: vi.fn() });

afterEach(wipeSessionSecrets);

describe('login password', () => {
  it('is kept in memory until it is forgotten', () => {
    expect(getLoginPassword()).toBeUndefined();

    rememberLoginPassword('login password');
    expect(getLoginPassword()).toBe('login password');

    forgetLoginPassword();
    expect(getLoginPassword()).toBeUndefined();
  });
});

describe('pending unlock', () => {
  it('is handed over once and then no longer held', () => {
    const unlock = pendingUnlock();
    holdPendingUnlock(unlock);
    expect(hasPendingUnlock()).toBe(true);

    expect(takePendingUnlock()).toBe(unlock);
    expect(hasPendingUnlock()).toBe(false);
    expect(takePendingUnlock()).toBeUndefined();
    expect(unlock.discard).not.toHaveBeenCalled();
  });

  it('wipes the previous one when another is held', () => {
    const first = pendingUnlock();
    holdPendingUnlock(first);

    holdPendingUnlock(pendingUnlock());

    expect(first.discard).toHaveBeenCalledOnce();
  });

  it('is wiped when discarded', () => {
    const unlock = pendingUnlock();
    holdPendingUnlock(unlock);

    discardPendingUnlock();

    expect(unlock.discard).toHaveBeenCalledOnce();
    expect(hasPendingUnlock()).toBe(false);
  });
});

describe('wipeSessionSecrets', () => {
  it('forgets the login password and wipes the pending unlock', () => {
    const unlock = pendingUnlock();
    rememberLoginPassword('login password');
    holdPendingUnlock(unlock);

    wipeSessionSecrets();

    expect(getLoginPassword()).toBeUndefined();
    expect(unlock.discard).toHaveBeenCalledOnce();
    expect(unlock.commit).not.toHaveBeenCalled();
  });
});
