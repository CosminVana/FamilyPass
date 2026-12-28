import { renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { isPasswordReuse } from '~/security/passwordReuse';
import {
  discardPendingUnlock,
  getLoginPassword,
  holdPendingUnlock,
  rememberLoginPassword,
  wipeSessionSecrets,
} from '~/security/sessionSecrets';
import { setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import { useChangeLoginPassword } from '../useChangeLoginPassword';

const LOGIN_PASSWORD = 'Harbor-Maple-Quartz-Seventy-1!';
const MASTER_PASSWORD = 'harbor-maple-quartz-seventy';
const NEW_PASSWORD = 'a brand new login passphrase';
const URL = `${MOCK_BASE_URL}/account/password`;

afterEach(() => wipeSessionSecrets());

const setup = () => {
  const store = setupStore({ auth: { status: 'signedIn' } });
  const wrapper = ({ children }: PropsWithChildren) => (
    <Provider store={store}>{children}</Provider>
  );
  return renderHook(() => useChangeLoginPassword(), { wrapper }).result.current;
};

const hold = () => {
  const commit = vi.fn();
  const discard = vi.fn();
  holdPendingUnlock({
    commit,
    discard,
    conflictsWith: (candidate) => isPasswordReuse(MASTER_PASSWORD, candidate),
  });
  return { commit, discard };
};

const respondWith = (body: unknown, status: number) =>
  server.use(http.put(URL, () => HttpResponse.json(body as object, { status })));

describe('useChangeLoginPassword', () => {
  it('changes the password with the one kept since sign-in, then opens the waiting account', async () => {
    rememberLoginPassword(LOGIN_PASSWORD);
    const { commit } = hold();
    let request: Request | undefined;
    server.use(
      http.put(URL, ({ request: incoming }) => {
        request = incoming.clone();
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const result = await setup()(NEW_PASSWORD);

    expect(result).toEqual({ status: 'changed', unlocked: true });
    expect(commit).toHaveBeenCalledOnce();
    expect(getLoginPassword()).toBeUndefined();
    expect(await request?.json()).toEqual({
      currentPassword: LOGIN_PASSWORD,
      newPassword: NEW_PASSWORD,
    });
    expect(request?.headers.has('X-Auth-Key')).toBe(false);
  });

  it('refuses a new password that resembles the master password without sending anything', async () => {
    rememberLoginPassword(LOGIN_PASSWORD);
    const { commit } = hold();
    let sent = false;
    server.use(
      http.put(URL, () => {
        sent = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const result = await setup()('Harbor-Maple-Quartz-Seventy-2025!');

    expect(result).toEqual({ status: 'similarToMaster' });
    expect(sent).toBe(false);
    expect(commit).not.toHaveBeenCalled();
    expect(getLoginPassword()).toBe(LOGIN_PASSWORD);
  });

  it('reports a finished change even when nothing was waiting (after a reload the account is gone)', async () => {
    rememberLoginPassword(LOGIN_PASSWORD);

    expect(await setup()(NEW_PASSWORD)).toEqual({ status: 'changed', unlocked: false });
    expect(getLoginPassword()).toBeUndefined();
  });

  it('asks to unlock again when the device no longer has the login password', async () => {
    hold();

    expect(await setup()(NEW_PASSWORD)).toEqual({ status: 'expired' });
  });

  it('asks to unlock again when the server says the remembered password is wrong', async () => {
    rememberLoginPassword(LOGIN_PASSWORD);
    hold();
    respondWith({ isValid: false, errors: { CurrentPassword: ['not correct'] } }, 400);

    expect(await setup()(NEW_PASSWORD)).toEqual({ status: 'expired' });
  });

  it('shows the server message when the new password is refused and keeps the account waiting', async () => {
    rememberLoginPassword(LOGIN_PASSWORD);
    const { commit, discard } = hold();
    respondWith(
      { isValid: false, errors: { NewPassword: ['This password appeared in a data breach.'] } },
      400,
    );

    const result = await setup()(NEW_PASSWORD);

    expect(result).toEqual({
      status: 'rejected',
      message: 'This password appeared in a data breach.',
    });
    expect(commit).not.toHaveBeenCalled();
    expect(discard).not.toHaveBeenCalled();
    expect(getLoginPassword()).toBe(LOGIN_PASSWORD);
    discardPendingUnlock();
  });

  it.each([
    ['lockedOut', 400, { isValid: false, errors: { LockedOut: ['Too many failed attempts.'] } }],
    ['tooManyRequests', 429, { isValid: false, errors: { '': ['Too many requests.'] } }],
    ['failed', 500, { isValid: false, errors: { '': ['Oops'] } }],
  ] as const)('reports %s', async (status, httpStatus, body) => {
    rememberLoginPassword(LOGIN_PASSWORD);
    hold();
    respondWith(body, httpStatus);

    expect(await setup()(NEW_PASSWORD)).toEqual({ status });
  });
});
