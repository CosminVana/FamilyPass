import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { useLocation } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import {
  hasPendingUnlock,
  holdPendingUnlock,
  rememberLoginPassword,
} from '~/security/sessionSecrets';
import { renderWithProviders } from '~/test';
import { mockAuthUser } from '~/test/__mocks__/authUserMock';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { createServerAccount, serveAccount, type ServerAccount } from '~/test/account';
import { setMockPreferences } from '~/test/handlers/account';
import { server } from '~/test/server';

import { Unlock } from '../component';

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

const Where = () => {
  const { pathname, search } = useLocation();
  return <p>{`at ${pathname}${search}`}</p>;
};

const setup = (route = '/unlock', notice?: 'authKeyRejected') => {
  serveAccount(account);
  server.use(
    http.get(`${MOCK_BASE_URL}/auth/current-user-details`, () =>
      HttpResponse.json(mockAuthUser({ id: account.userId, email: account.email })),
    ),
  );
  return renderWithProviders(<Unlock />, {
    route,
    routes: [{ path: '/unlock/change-login-password', element: <Where /> }],
    preloadedState: { auth: { status: 'signedIn', notice } },
  });
};

const enterMasterPassword = async (user: ReturnType<typeof setup>['user'], password: string) => {
  await user.type(screen.getByLabelText('Master password'), password);
  await user.click(screen.getByRole('button', { name: 'Unlock' }));
};

describe('Unlock', () => {
  it('shows who is locked out, a master password field, the lost master password page link and Sign out', async () => {
    const { user, store } = setup();

    expect(screen.getByRole('heading', { level: 1, name: 'Unlock' })).toBeInTheDocument();
    expect(await screen.findByText(account.email)).toBeInTheDocument();
    expect(screen.getByLabelText('Master password')).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Forgot master password?' })).toHaveAttribute(
      'href',
      '/forgot-master-password',
    );

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(store.getState().auth.status).toBe('signedOut'));
  });

  it('unlocks with the master password and puts the personal vault key into the key ring', async () => {
    const { user } = setup();

    await enterMasterPassword(user, account.masterPassword);

    await waitFor(() => expect(keyRing.isUnlocked()).toBe(true));
    expect(keyRing.hasVaultKey(account.vaultId, 1)).toBe(true);
  });

  it('explains why the vault was locked when the API refused the auth key, until it is unlocked again', async () => {
    const { user, store } = setup('/unlock', 'authKeyRejected');

    expect(screen.getByRole('alert')).toHaveTextContent(
      "Your session couldn't prove your master password. Unlock again.",
    );

    await enterMasterPassword(user, account.masterPassword);

    await waitFor(() => expect(keyRing.isUnlocked()).toBe(true));
    expect(store.getState().auth.notice).toBeUndefined();
  });

  it('says after how many idle minutes the vault locks', async () => {
    setMockPreferences({ autoLockMinutes: 5 });
    setup();

    expect(await screen.findByText('Locked after 5 minutes of inactivity.')).toBeInTheDocument();
  });

  it('shows no such explanation on a normal visit', () => {
    setup();

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('asks for the master password before doing anything', async () => {
    const { user } = setup();

    await user.click(screen.getByRole('button', { name: 'Unlock' }));

    expect(await screen.findByText('Enter a master password.')).toBeInTheDocument();
    expect(keyRing.isUnlocked()).toBe(false);
  });

  it('says a wrong master password is incorrect, clears the field and stays locked', async () => {
    const { user } = setup();

    await enterMasterPassword(user, 'not the master password');

    expect(await screen.findByText('That master password is incorrect.')).toBeInTheDocument();
    expect(screen.getByLabelText('Master password')).toHaveValue('');
    expect(keyRing.isUnlocked()).toBe(false);
  });

  it('slows down after five wrong attempts', async () => {
    const { user } = setup();

    for (let attempt = 1; attempt <= 4; attempt++) {
      await enterMasterPassword(user, 'wrong');
      await screen.findByText('That master password is incorrect.');
      await waitFor(() => expect(screen.getByRole('button', { name: 'Unlock' })).toBeEnabled());
    }
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    await enterMasterPassword(user, 'wrong');

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Too many wrong attempts. Try again in 2 seconds.',
    );
    expect(screen.getByRole('button', { name: 'Unlock' })).toBeDisabled();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Unlock' })).toBeEnabled(), {
      timeout: 4000,
    });
  });

  it('refuses KDF parameters outside the allowed range with a security warning', async () => {
    const { user } = setup();
    server.use(
      http.get(`${MOCK_BASE_URL}/account/keys`, () =>
        HttpResponse.json({ ...account.keys, kdfMemoryKiB: 1024 }),
      ),
    );

    await enterMasterPassword(user, account.masterPassword);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unlocking was refused for your safety.',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('outside the range this app accepts');
    expect(keyRing.isUnlocked()).toBe(false);
  });

  it('warns when the account data fails its integrity checks', async () => {
    const { user } = setup();
    server.use(
      http.get(`${MOCK_BASE_URL}/account/keys`, () =>
        HttpResponse.json({ ...account.keys, publicKeySignature: account.keys.publicSigningKey }),
      ),
    );

    await enterMasterPassword(user, account.masterPassword);

    expect(await screen.findByRole('alert')).toHaveTextContent("didn't pass the integrity checks");
  });

  it('reports a network problem without blaming the password', async () => {
    const { user } = setup();
    server.use(http.get(`${MOCK_BASE_URL}/vaults`, () => HttpResponse.error()));

    await enterMasterPassword(user, account.masterPassword);

    expect(await screen.findByRole('alert')).toHaveTextContent("couldn't unlock your vault");
    expect(screen.queryByText('That master password is incorrect.')).not.toBeInTheDocument();
  });

  it('goes to the change password page and keeps returnTo when the master password equals the login password', async () => {
    const { user } = setup('/unlock?returnTo=%2Fvaults');
    rememberLoginPassword(account.masterPassword);

    await enterMasterPassword(user, account.masterPassword);

    expect(
      await screen.findByText('at /unlock/change-login-password?returnTo=%2Fvaults'),
    ).toBeInTheDocument();
    expect(keyRing.isUnlocked()).toBe(false);
    expect(hasPendingUnlock()).toBe(true);
  });

  it('drops an account that waited behind the change password page when the unlock screen is opened again', () => {
    const discard = vi.fn();
    holdPendingUnlock({ commit: vi.fn(), discard });

    setup();

    expect(discard).toHaveBeenCalledOnce();
    expect(hasPendingUnlock()).toBe(false);
  });
});
