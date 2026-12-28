import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { isPasswordReuse } from '~/security/passwordReuse';
import {
  getLoginPassword,
  holdPendingUnlock,
  rememberLoginPassword,
  wipeSessionSecrets,
} from '~/security/sessionSecrets';
import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { server } from '~/test/server';

import { ChangeLoginPassword } from '../component';

const LOGIN_PASSWORD = 'Harbor-Maple-Quartz-Seventy-1!';
const MASTER_PASSWORD = 'harbor-maple-quartz-seventy';
const NEW_PASSWORD = 'a brand new login passphrase';
const ROUTE = '/unlock/change-login-password?returnTo=%2Fvaults';

afterEach(() => wipeSessionSecrets());

const Where = () => {
  const { pathname, search } = useLocation();
  return <p>{`at ${pathname}${search}`}</p>;
};

const hold = () => {
  const commit = vi.fn();
  const discard = vi.fn();
  rememberLoginPassword(LOGIN_PASSWORD);
  holdPendingUnlock({
    commit,
    discard,
    conflictsWith: (candidate) => isPasswordReuse(MASTER_PASSWORD, candidate),
  });
  return { commit, discard };
};

const setup = (route = ROUTE) =>
  renderWithProviders(<ChangeLoginPassword />, {
    route,
    routes: [
      { path: '/unlock', element: <Where /> },
      { path: '/vaults', element: <Where /> },
    ],
    preloadedState: { auth: { status: 'signedIn' } },
  });

const fill = async (
  user: ReturnType<typeof setup>['user'],
  password: string,
  confirmation = password,
) => {
  await user.type(screen.getByLabelText(/^New login password/), password);
  await user.type(screen.getByLabelText(/^Confirm new login password/), confirmation);
  await user.click(screen.getByRole('button', { name: 'Change and continue' }));
};

const failWith = (body: Record<string, unknown>, status = 400) =>
  server.use(
    http.put(`${MOCK_BASE_URL}/account/password`, () => HttpResponse.json(body, { status })),
  );

describe('ChangeLoginPassword', () => {
  it('explains the reuse and asks for a new login password while the vault stays closed', () => {
    const { commit } = hold();
    setup();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Change your login password' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/same as, or very close to, your master password/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^New login password/)).toHaveFocus();
    expect(
      screen.getByText('At least 12 characters, and not like your master password.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(commit).not.toHaveBeenCalled();
  });

  it('goes back to unlock when nothing is waiting (e.g. after a reload), keeping returnTo', () => {
    setup();

    expect(screen.getByText('at /unlock?returnTo=%2Fvaults')).toBeInTheDocument();
  });

  it('validates length and confirmation before sending anything', async () => {
    const { commit } = hold();
    const { user } = setup();

    await fill(user, 'too short', 'different');

    expect(
      await screen.findByText('Use at least 12 characters for your login password.'),
    ).toBeInTheDocument();
    expect(screen.getByText("Passwords don't match.")).toBeInTheDocument();
    expect(commit).not.toHaveBeenCalled();
  });

  it('blocks a password that resembles the master password and keeps the account closed', async () => {
    const { commit } = hold();
    const { user } = setup();

    await fill(user, 'Harbor-Maple-Quartz-Seventy-2025!');

    expect(
      await screen.findByText(/the same as, or too close to, your master password/),
    ).toBeInTheDocument();
    expect(commit).not.toHaveBeenCalled();
    expect(getLoginPassword()).toBe(LOGIN_PASSWORD);
  });

  it('changes the password, opens the vault and continues to returnTo', async () => {
    const { commit } = hold();
    const { user } = setup();

    await fill(user, NEW_PASSWORD);

    expect(await screen.findByText('at /vaults')).toBeInTheDocument();
    expect(commit).toHaveBeenCalledOnce();
    expect(getLoginPassword()).toBeUndefined();
  });

  it('shows the server message when it refuses the new password', async () => {
    const { commit } = hold();
    failWith({
      isValid: false,
      errors: { NewPassword: ['This password appeared in a data breach.'] },
    });
    const { user } = setup();

    await fill(user, NEW_PASSWORD);

    expect(await screen.findByText('This password appeared in a data breach.')).toBeInTheDocument();
    expect(commit).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^New login password/)).toBeEnabled();
  });

  it.each([
    ['LockedOut', 400, 'Too many attempts. Try again in 15 minutes.'],
    ['', 429, 'Too many attempts. Wait a minute and try again.'],
    ['', 500, "The login password couldn't be changed. Try again."],
  ])('reports a problem (%j, HTTP %i)', async (key, status, message) => {
    hold();
    failWith({ isValid: false, errors: { [key]: ['x'] } }, status);
    const { user } = setup();

    await fill(user, NEW_PASSWORD);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('sends the user to unlock again when the remembered login password is no longer right', async () => {
    hold();
    failWith({ isValid: false, errors: { CurrentPassword: ['not correct'] } });
    const { user } = setup();

    await fill(user, NEW_PASSWORD);

    expect(await screen.findByText('at /unlock?returnTo=%2Fvaults')).toBeInTheDocument();
  });

  it('signing out wipes the waiting account', async () => {
    const { discard } = hold();
    const { user, store } = setup();

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(store.getState().auth.status).toBe('signedOut'));
    expect(discard).toHaveBeenCalled();
    expect(getLoginPassword()).toBeUndefined();
  });
});
