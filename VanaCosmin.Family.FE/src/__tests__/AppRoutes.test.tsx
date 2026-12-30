import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import { keyRing } from '~/crypto';
import { encryptNewItem } from '~/features/VaultData';
import { type AccountKeysResponse, getAccessToken } from '~/store';
import { renderWithProviders } from '~/test';
import { mockAuth } from '~/test/__mocks__/authUserMock';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { createServerAccount, serveAccount, type ServerAccount } from '~/test/account';
import { unlockTestKeyRing } from '~/test/crypto';
import { setMockPreferences, setMockServerAccount } from '~/test/handlers/account';
import { setMockItems } from '~/test/handlers/items';
import { makeTestVault, serverItem } from '~/test/items';
import { server } from '~/test/server';

import { AppRoutes } from '../AppRoutes';

vi.mock('~/crypto/kdf', async (importOriginal) =>
  (await import('~/test/lowCostKdf')).mockKdfModule(await importOriginal()),
);

let account: ServerAccount;

beforeAll(async () => {
  account = await createServerAccount();
});

afterEach(async () => {
  keyRing.lock();
  await page.viewport(414, 896);
});

const h1 = () => screen.getByRole('heading', { level: 1 });

describe('AppRoutes', () => {
  it('sends a signed-in but locked user to the unlock screen', async () => {
    renderWithProviders(<AppRoutes />, {
      route: '/login',
      preloadedState: { auth: { status: 'signedIn' } },
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Unlock' })).toBeInTheDocument();
  });

  it('routes a signed-out user to the login page', () => {
    renderWithProviders(<AppRoutes />, {
      route: '/',
      preloadedState: { auth: { status: 'signedOut' } },
    });

    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('restores the session from the refresh cookie on page load, signed in but locked', async () => {
    server.use(
      http.post(`${MOCK_BASE_URL}/auth/refresh`, () =>
        HttpResponse.json(mockAuth({ accessToken: 'restored-token' })),
      ),
    );

    const { store } = renderWithProviders(<AppRoutes />, { route: '/items/5' });

    expect(screen.getByLabelText('Loading')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Unlock' })).toBeInTheDocument();
    expect(store.getState().auth.status).toBe('signedIn');
    expect(getAccessToken()).toBe('restored-token');
  });

  it('shows the login page when there is no session to restore', async () => {
    const { store } = renderWithProviders(<AppRoutes />, { route: '/' });

    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(store.getState().auth.status).toBe('signedOut');
  });

  it('signs in, unlocks and lands on the items screen with the personal vault key in the key ring', async () => {
    serveAccount(account);
    const { user, store } = renderWithProviders(<AppRoutes />, {
      route: '/login',
      preloadedState: { auth: { status: 'signedOut' } },
    });

    await user.type(screen.getByRole('textbox', { name: 'Email' }), account.email);
    await user.type(screen.getByLabelText(/^Login password/), account.loginPassword);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Unlock' })).toBeInTheDocument();
    expect(store.getState().auth.status).toBe('signedIn');
    expect(keyRing.isUnlocked()).toBe(false);

    await user.type(screen.getByLabelText('Master password'), account.masterPassword);
    await user.click(screen.getByRole('button', { name: 'Unlock' }));

    await waitFor(() => expect(h1()).toHaveTextContent('All items'));
    expect(keyRing.hasVaultKey(account.vaultId, 1)).toBe(true);
  });

  it('continues to the page the user came from after unlocking', async () => {
    serveAccount(account);
    const { user } = renderWithProviders(<AppRoutes />, {
      route: '/settings/devices',
      preloadedState: { auth: { status: 'signedIn' } },
    });
    expect(h1()).toHaveTextContent('Unlock');

    await user.type(screen.getByLabelText('Master password'), account.masterPassword);
    await user.click(screen.getByRole('button', { name: 'Unlock' }));

    await waitFor(() => expect(h1()).toHaveTextContent('Devices and sessions'));
  });

  it('auto-locks after the configured idle time and unlocking with the master password restores the page', async () => {
    setMockPreferences({ autoLockMinutes: 1 });
    serveAccount(account);
    const { user } = renderWithProviders(<AppRoutes />, {
      route: '/vaults',
      preloadedState: { auth: { status: 'signedIn' } },
    });
    await user.type(await screen.findByLabelText('Master password'), account.masterPassword);
    await screen.findByText('Locked after 1 minute of inactivity.');
    await user.click(screen.getByRole('button', { name: 'Unlock' }));
    await waitFor(() => expect(h1()).toHaveTextContent('Vaults'));
    expect(keyRing.isUnlocked()).toBe(true);

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 61_000 });
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    vi.useRealTimers();

    await waitFor(() => expect(h1()).toHaveTextContent('Unlock'));
    expect(keyRing.isUnlocked()).toBe(false);
    expect(() => keyRing.authKey()).toThrow(/locked/);

    await user.type(screen.getByLabelText('Master password'), account.masterPassword);
    await user.click(screen.getByRole('button', { name: 'Unlock' }));
    await waitFor(() => expect(h1()).toHaveTextContent('Vaults'));
  });

  const reachChangeLoginPassword = async () => {
    const reused = await createServerAccount({
      email: 'bob@example.com',
      loginPassword: 'Harbor-Maple-Quartz-Seventy-1!',
      masterPassword: 'harbor-maple-quartz-seventy',
    });
    serveAccount(reused);
    const { user } = renderWithProviders(<AppRoutes />, {
      route: '/login?returnTo=%2Fvaults',
      preloadedState: { auth: { status: 'signedOut' } },
    });
    await user.type(screen.getByRole('textbox', { name: 'Email' }), reused.email);
    await user.type(screen.getByLabelText(/^Login password/), reused.loginPassword);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByLabelText('Master password');

    await user.type(screen.getByLabelText('Master password'), reused.masterPassword);
    await user.click(screen.getByRole('button', { name: 'Unlock' }));
    await waitFor(() => expect(h1()).toHaveTextContent('Change your login password'));
    return user;
  };

  it('keeps the vault closed and goes to the change password page when the master password equals the login password', async () => {
    await reachChangeLoginPassword();

    expect(keyRing.isUnlocked()).toBe(false);
  });

  it('opens the vault and continues to returnTo once the change password page changed the login password', async () => {
    const user = await reachChangeLoginPassword();

    await user.type(screen.getByLabelText(/^New login password/), 'a brand new login passphrase');
    await user.type(
      screen.getByLabelText(/^Confirm new login password/),
      'a brand new login passphrase',
    );
    await user.click(screen.getByRole('button', { name: 'Change and continue' }));

    await waitFor(() => expect(h1()).toHaveTextContent('Vaults'));
    expect(keyRing.isUnlocked()).toBe(true);
  });

  it('the change password page refuses a new login password that still resembles the master password', async () => {
    const user = await reachChangeLoginPassword();

    await user.type(screen.getByLabelText(/^New login password/), 'Harbor-Maple-Quartz-Seventy-2!');
    await user.type(
      screen.getByLabelText(/^Confirm new login password/),
      'Harbor-Maple-Quartz-Seventy-2!',
    );
    await user.click(screen.getByRole('button', { name: 'Change and continue' }));

    expect(await screen.findByText(/too close to, your master password/)).toBeInTheDocument();
    expect(h1()).toHaveTextContent('Change your login password');
    expect(keyRing.isUnlocked()).toBe(false);
  });
  it('visiting an unlocked route while locked goes to /unlock and returns afterwards', async () => {
    renderWithProviders(<AppRoutes />, {
      route: '/settings/devices',
      preloadedState: { auth: { status: 'signedIn' } },
    });
    expect(h1()).toHaveTextContent('Unlock');

    await act(() => unlockTestKeyRing());

    expect(h1()).toHaveTextContent('Devices and sessions');
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/settings');
  });

  it('Lock now leaves the screen for /unlock; unlocking returns to it', async () => {
    await unlockTestKeyRing();
    const { user } = renderWithProviders(<AppRoutes />, {
      route: '/vaults/abc/invite',
      preloadedState: { auth: { status: 'signedIn' } },
    });
    expect(h1()).toHaveTextContent('Add person');

    await user.click(screen.getByRole('button', { name: 'Lock now' }));
    expect(h1()).toHaveTextContent('Unlock');

    await act(() => unlockTestKeyRing());
    expect(h1()).toHaveTextContent('Add person');
  });

  it('locking while an item is being edited drops the draft without asking and returns to the form after unlocking', async () => {
    await unlockTestKeyRing();
    const { vault } = makeTestVault({ name: 'My vault', type: 'Personal' });
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [vault] });
    setMockItems([]);
    const { user } = renderWithProviders(<AppRoutes />, {
      route: '/items/new',
      preloadedState: { auth: { status: 'signedIn' } },
    });
    await user.type(await screen.findByLabelText(/^Title/), 'Draft with a secret');
    await user.type(screen.getByLabelText('Password'), 'draft-password-123');

    await user.click(screen.getByRole('button', { name: 'Lock now' }));

    expect(h1()).toHaveTextContent('Unlock');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Draft with a secret');
    expect(document.querySelector('input[value="draft-password-123"]')).toBeNull();

    await act(() => unlockTestKeyRing());
    expect(await screen.findByLabelText(/^Title/)).toHaveValue('');
  });

  it('locking while an item is open returns to the same item after unlocking', async () => {
    await unlockTestKeyRing();
    const { vault } = makeTestVault({ name: 'My vault', type: 'Personal' });
    const { request } = encryptNewItem(vault, { type: 'login', title: 'GitHub', password: 'pw' });
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [vault] });
    setMockItems([serverItem(request)]);
    const { user } = renderWithProviders(<AppRoutes />, {
      route: `/items/${request.id}`,
      preloadedState: { auth: { status: 'signedIn' } },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'GitHub' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Lock now' }));
    expect(h1()).toHaveTextContent('Unlock');
    expect(document.body.textContent).not.toContain('GitHub');

    await act(() => unlockTestKeyRing());
    expect(await screen.findByRole('heading', { level: 1, name: 'GitHub' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Password hidden' })).toBeInTheDocument();
  });

  it.each([
    ['/', 'All items'],
    ['/items', 'All items'],
    ['/items/new', 'New item'],
    ['/items/trash', 'Trash'],
    ['/items/1', 'Item'],
    ['/items/1/history', 'History'],
    ['/generator', 'Password generator'],
    ['/vaults', 'Vaults'],
    ['/vaults/new', 'New shared vault'],
    ['/vaults/1/removed/2', 'After removing someone'],
    ['/people/1/verify', 'Compare fingerprints'],
    ['/families/1/members', 'Family members'],
    ['/settings/keys', 'Encryption keys'],
    ['/somewhere/unknown', 'All items'],
  ])('unlocked: %s shows the "%s" screen in the shell', async (route, title) => {
    await unlockTestKeyRing();
    renderWithProviders(<AppRoutes />, {
      route,
      preloadedState: { auth: { status: 'signedIn' } },
    });

    expect(h1()).toHaveTextContent(title);
    expect(screen.getByRole('button', { name: 'Lock now' })).toBeInTheDocument();
  });

  it.each([
    ['/register', 'Create your account'],
    ['/register/master-password', 'Create your account'],
    ['/forgot-password', 'Reset your login password'],
    ['/reset-password#userId=u&token=x', 'Choose a new login password'],
    ['/reset-password', 'Open the link again'],
    ['/register/confirm-email', 'Check your inbox'],
    ['/forgot-master-password', "Your master password can't be recovered"],
    ['/families/invitations#token=abc', 'Family invitation'],
  ])('signed out: %s shows "%s"', (route, title) => {
    renderWithProviders(<AppRoutes />, {
      route,
      preloadedState: { auth: { status: 'signedOut' } },
    });

    expect(h1()).toHaveTextContent(title);
  });

  it.each([
    ['/confirm-email#token=x', 'Open the link again'],
    ['/forgot-master-password', "Your master password can't be recovered"],
    ['/families/invitations#token=abc', 'Family invitation'],
    ['/unlock/change-login-password', 'Unlock'],
    ['/forgot-password', 'Unlock'],
    ['/reset-password#userId=u&token=x', 'Choose a new login password'],
  ])('signed in (locked): %s shows "%s"', (route, title) => {
    renderWithProviders(<AppRoutes />, {
      route,
      preloadedState: { auth: { status: 'signedIn' } },
    });

    expect(h1()).toHaveTextContent(title);
  });
});
