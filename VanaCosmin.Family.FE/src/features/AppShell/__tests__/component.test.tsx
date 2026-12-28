import { AddRounded } from '@mui/icons-material';
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import { keyRing } from '~/crypto';
import { getSodium } from '~/crypto/sodium';
import { encryptNewItem } from '~/features/VaultData';
import { type AccountKeysResponse, getAccessToken, setAccessToken } from '~/store';
import { renderWithProviders } from '~/test';
import { mockAuthUser } from '~/test/__mocks__/authUserMock';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { TEST_FOLDER_ID, TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { serverFolder } from '~/test/folders';
import { setMockPreferences, setMockServerAccount } from '~/test/handlers/account';
import { setMockFolders } from '~/test/handlers/folders';
import { setMockItems } from '~/test/handlers/items';
import { makeTestVault, serverItem } from '~/test/items';
import { server } from '~/test/server';

import { AppPage, AppShell } from '..';

const CHILD_FOLDER_ID = 'fedcba98-7654-4321-8fed-cba987654321';

const renderShell = (route: string) =>
  renderWithProviders(
    <Routes>
      <Route element={<AppShell />}>
        <Route
          path="/items"
          element={
            <AppPage
              title="All items"
              primaryAction={{ label: 'New item', icon: <AddRounded />, to: '/items/new' }}
            >
              List
            </AppPage>
          }
        />
        <Route
          path="/items/:itemId"
          element={
            <AppPage title="Item" backTo="/items">
              Details
            </AppPage>
          }
        />
        <Route path="/items/new" element={<h1>New item page</h1>} />
      </Route>
    </Routes>,
    { route, preloadedState: { auth: { status: 'signedIn' } } },
  );

const mainNavigationLinks = () =>
  within(screen.getByRole('navigation', { name: 'Main' }))
    .getAllByRole('link')
    .map((link) => link.textContent || link.getAttribute('aria-label'));

afterEach(async () => {
  keyRing.lock();
  await page.viewport(414, 896);
});

describe('AppShell', () => {
  it('xs (<600px): bottom navigation with 4 destinations, a FAB and Lock now in the app bar', async () => {
    await page.viewport(390, 800);
    renderShell('/items');

    expect(screen.getByRole('heading', { level: 1, name: 'All items' })).toBeInTheDocument();
    expect(mainNavigationLinks()).toEqual(['Items', 'Vaults', 'Families', 'Settings']);
    expect(screen.getByRole('link', { name: 'Items' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Lock now' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'New item' })).toHaveLength(1);
    expect(getComputedStyle(screen.getByRole('link', { name: 'New item' })).position).toBe('fixed');
  });

  it('xs: detail pages hide the bottom navigation and show a back arrow', async () => {
    await page.viewport(390, 800);
    const { user } = renderShell('/items/42');

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Back' }));
    expect(screen.getByRole('heading', { level: 1, name: 'All items' })).toBeInTheDocument();
  });

  it('sm (600–899px): an 80px rail with all 5 destinations, the main action in the app bar', async () => {
    await page.viewport(700, 800);
    const { user } = renderShell('/items');

    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(nav.getBoundingClientRect().width).toBe(80);
    expect(mainNavigationLinks()).toEqual([
      'Family Vault',
      'Items',
      'Vaults',
      'Families',
      'Generator',
      'Settings',
    ]);
    expect(screen.getAllByRole('button', { name: 'Lock now' })).toHaveLength(2);

    const newItem = screen.getByRole('link', { name: 'New item' });
    expect(getComputedStyle(newItem).position).not.toBe('fixed');
    await user.click(newItem);
    expect(screen.getByRole('heading', { name: 'New item page' })).toBeInTheDocument();
  });

  it('sm: detail pages keep the rail and show a back arrow', async () => {
    await page.viewport(700, 800);
    renderShell('/items/42');

    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back' })).toBeInTheDocument();
  });

  it.each([1000, 1280])(
    '%ipx (md/lg): a 264px drawer with brand, lock section and the account',
    async (width) => {
      server.use(
        http.get(`${MOCK_BASE_URL}/auth/current-user-details`, () =>
          HttpResponse.json(mockAuthUser({ email: 'cosmin@example.com' })),
        ),
      );
      await page.viewport(width, 900);
      renderShell('/items');

      const nav = screen.getByRole('navigation', { name: 'Main' });
      expect(nav.getBoundingClientRect().width).toBe(264);
      expect(within(nav).getByText('Family Vault')).toBeInTheDocument();
      expect(within(nav).getByText('Unlocked. Locks after 15 min idle.')).toBeInTheDocument();
      expect(within(nav).getByRole('button', { name: 'Lock now' })).toHaveTextContent('Lock now');
      expect(await within(nav).findByRole('link', { name: /cosmin@example.com/ })).toHaveAttribute(
        'href',
        '/settings/account',
      );
      expect(within(nav).getByRole('link', { name: 'Items' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    },
  );

  it.each([
    [390, 'app bar'],
    [1000, 'drawer'],
  ])('Lock now (%ipx, %s) locks the key ring', async (width) => {
    await page.viewport(width, 900);
    await unlockTestKeyRing();
    const { user } = renderShell('/items');

    const buttons = screen.getAllByRole('button', { name: 'Lock now' });
    await user.click(buttons[buttons.length - 1]);

    expect(keyRing.isUnlocked()).toBe(false);
  });

  it('Lock now zeroes the key buffers and keeps the access token and session', async () => {
    await page.viewport(1000, 900);
    await unlockTestKeyRing();
    setAccessToken('access-token');
    const memzero = vi.spyOn(getSodium(), 'memzero');
    const { user, store } = renderShell('/items');

    await user.click(
      within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', {
        name: 'Lock now',
      }),
    );

    expect(memzero).toHaveBeenCalledTimes(5);
    expect(keyRing.isUnlocked()).toBe(false);
    expect(getAccessToken()).toBe('access-token');
    expect(store.getState().auth.status).toBe('signedIn');
    memzero.mockRestore();
    setAccessToken(null);
  });

  it('md+: the drawer lists the vaults, each filtering the items', async () => {
    await unlockTestKeyRing();
    const mine = makeTestVault({ id: TEST_VAULT_ID, name: 'My vault', type: 'Personal' });
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [mine.vault] });
    setMockItems([
      serverItem(encryptNewItem(mine.vault, { type: 'note', title: 'One' }).request),
      serverItem(encryptNewItem(mine.vault, { type: 'note', title: 'Two' }).request),
    ]);
    await page.viewport(1000, 900);
    renderShell('/items');

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const link = await within(nav).findByRole('link', { name: 'My vault' });
    expect(link).toHaveAttribute('href', `/items?vault=${TEST_VAULT_ID}`);
    await waitFor(() =>
      expect(link.querySelector(`[data-count="${TEST_VAULT_ID}"]`)).toHaveTextContent('2'),
    );
  });

  it('md+: the drawer shows the folder tree of the open vault, with the open folder marked', async () => {
    await unlockTestKeyRing();
    const mine = makeTestVault({ id: TEST_VAULT_ID, name: 'My vault', type: 'Personal' });
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [mine.vault] });
    setMockFolders([
      serverFolder(mine.vault, TEST_FOLDER_ID, 'Banking'),
      serverFolder(mine.vault, CHILD_FOLDER_ID, 'Cards', TEST_FOLDER_ID),
    ]);
    await page.viewport(1000, 900);
    renderShell(`/items?vault=${TEST_VAULT_ID}&folder=${CHILD_FOLDER_ID}`);

    const tree = await screen.findByRole('group', { name: 'Folders of My vault' });
    const links = within(tree).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Banking', 'Cards']);
    expect(links[0]).toHaveAttribute(
      'href',
      `/items?vault=${TEST_VAULT_ID}&folder=${TEST_FOLDER_ID}`,
    );
    expect(links[0]).not.toHaveAttribute('aria-current');
    expect(links[1]).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: 'My vault' })).not.toHaveAttribute('aria-current');
  });

  it('sm: the rail shows no folders', async () => {
    await unlockTestKeyRing();
    const mine = makeTestVault({ id: TEST_VAULT_ID, name: 'My vault', type: 'Personal' });
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [mine.vault] });
    setMockFolders([serverFolder(mine.vault, TEST_FOLDER_ID, 'Banking')]);
    await page.viewport(700, 800);
    renderShell(`/items?vault=${TEST_VAULT_ID}`);

    expect(await screen.findByText('List')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /Folders of/ })).not.toBeInTheDocument();
  });

  it('md+: the drawer has a Trash entry, highlighted on its screen; the rail and bottom bar do not', async () => {
    await page.viewport(1000, 900);
    const { unmount } = renderShell('/items/trash');

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const trash = within(nav).getByRole('link', { name: 'Trash' });
    expect(trash).toHaveAttribute('href', '/items/trash');
    expect(trash).toHaveAttribute('aria-current', 'page');
    unmount();

    await page.viewport(700, 800);
    renderShell('/items');
    expect(screen.queryByRole('link', { name: 'Trash' })).not.toBeInTheDocument();
  });

  it('md+: the drawer has a Favorites entry, highlighted while the favorites filter is on', async () => {
    await unlockTestKeyRing();
    const mine = makeTestVault({ id: TEST_VAULT_ID, name: 'My vault', type: 'Personal' });
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [mine.vault] });
    await page.viewport(1000, 900);
    const { unmount } = renderShell('/items?filter=favorites');

    const nav = screen.getByRole('navigation', { name: 'Main' });
    const favorites = within(nav).getByRole('link', { name: 'Favorites' });
    expect(favorites).toHaveAttribute('href', '/items?filter=favorites');
    expect(favorites).toHaveAttribute('aria-current', 'page');
    expect(await within(nav).findByRole('link', { name: 'My vault' })).not.toHaveAttribute(
      'aria-current',
    );
    unmount();

    renderShell('/items');
    expect(screen.getByRole('link', { name: 'Favorites' })).not.toHaveAttribute('aria-current');
    expect(await screen.findByRole('link', { name: 'My vault' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('sm: the rail has no Favorites entry', async () => {
    await page.viewport(700, 800);
    renderShell('/items');
    expect(await screen.findByText('List')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Favorites' })).not.toBeInTheDocument();
  });

  it('shows the configured idle time in the lock section', async () => {
    setMockPreferences({ autoLockMinutes: 45 });
    await page.viewport(1000, 900);
    renderShell('/items');

    expect(
      await within(screen.getByRole('navigation', { name: 'Main' })).findByText(
        'Unlocked. Locks after 45 min idle.',
      ),
    ).toBeInTheDocument();
  });

  describe('auto-lock', () => {
    afterEach(() => vi.useRealTimers());

    it('locks when the configured idle time has passed, and not before', async () => {
      setMockPreferences({ autoLockMinutes: 1 });
      await page.viewport(1000, 900);
      await unlockTestKeyRing();
      renderShell('/items');
      await within(screen.getByRole('navigation', { name: 'Main' })).findByText(
        'Unlocked. Locks after 1 min idle.',
      );

      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 30_000 });
      window.dispatchEvent(new Event('focus'));
      expect(keyRing.isUnlocked()).toBe(true);

      vi.setSystemTime(Date.now() + 61_000);
      window.dispatchEvent(new Event('focus'));
      expect(keyRing.isUnlocked()).toBe(false);
    });
  });
});
