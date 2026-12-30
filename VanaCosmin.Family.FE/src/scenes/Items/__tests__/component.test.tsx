import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';

import { fromBase64, keyRing, toBase64 } from '~/crypto';
import { encryptNewItem, type ItemPayloadInput, VaultDataLayout } from '~/features/VaultData';
import { cancelClipboardClear } from '~/hooks/useClipboard';
import { type AccountKeysResponse, type ItemResponse } from '~/store';
import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { TEST_OTHER_USER_ID, TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { serverFolder } from '~/test/folders';
import { setMockServerAccount } from '~/test/handlers/account';
import { setMockFolders } from '~/test/handlers/folders';
import { getMockItems, setMockItems } from '~/test/handlers/items';
import { setMockVaultMembers } from '~/test/handlers/vaults';
import { makeTestVault, serverItem } from '~/test/items';
import { server } from '~/test/server';

import { Items } from '../component';

const SHARED_VAULT_ID = '99887766-5544-4332-8110-ffeeddccbbaa';

beforeEach(async () => {
  await unlockTestKeyRing();
});

afterEach(async () => {
  cancelClipboardClear();
  keyRing.lock();
  vi.restoreAllMocks();
  await page.viewport(414, 896);
});

const login = (title: string, extra: Partial<ItemPayloadInput> = {}): ItemPayloadInput => ({
  type: 'login',
  title,
  username: `${title.toLowerCase().replaceAll(' ', '.')}@example.com`,
  password: `pw-${title}`,
  ...extra,
});

function serve(personal: ItemPayloadInput[], shared: ItemPayloadInput[] = []) {
  const mine = makeTestVault({ id: TEST_VAULT_ID, name: 'My vault', type: 'Personal' });
  const family = makeTestVault({
    id: SHARED_VAULT_ID,
    name: 'Family',
    type: 'Shared',
    colour: '#1E9488',
  });
  setMockServerAccount({
    keys: {} as AccountKeysResponse,
    vaults: shared.length > 0 ? [mine.vault, family.vault] : [mine.vault],
  });

  const records: ItemResponse[] = [
    ...personal.map((payload) => serverItem(encryptNewItem(mine.vault, payload).request)),
    ...shared.map((payload) => serverItem(encryptNewItem(family.vault, payload).request)),
  ];
  setMockItems(records);
  return records;
}

const renderItems = (route = '/items') =>
  renderWithProviders(
    <Routes>
      <Route element={<VaultDataLayout />}>
        <Route path="/items" element={<Items />}>
          <Route path=":itemId" />
        </Route>
      </Route>
    </Routes>,
    { route, preloadedState: { auth: { status: 'signedIn' } } },
  );

const titles = () =>
  within(screen.getByRole('list', { name: 'Items' }))
    .getAllByRole('link')
    .map((link) => link.querySelector('.MuiTypography-subtitle1')!.textContent);

describe('Items', () => {
  it('lists the decrypted items by title and labels those outside My vault', async () => {
    serve([login('Netflix'), login('GitHub')], [login('Home Wi-Fi')]);
    renderItems();

    expect(await screen.findByText('GitHub')).toBeInTheDocument();
    expect(titles()).toEqual(['GitHub', 'Home Wi-Fi', 'Netflix']);
    expect(screen.getByText('github@example.com')).toBeInTheDocument();
    expect(screen.getAllByTitle('Family')).toHaveLength(2);
    expect(screen.queryByTitle('My vault')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /GitHub/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/items\/[0-9a-f-]{36}$/),
    );
    expect(screen.getByRole('heading', { level: 1, name: 'All items' })).toBeInTheDocument();
  });

  it('opens the generator from the app bar on phones only', async () => {
    serve([login('GitHub')]);
    renderItems();

    expect(await screen.findByText('GitHub')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Password generator' })).toHaveAttribute(
      'href',
      '/generator',
    );
  });

  it('lg: has no generator button in the app bar (it is in the navigation)', async () => {
    await page.viewport(1400, 900);
    serve([login('GitHub')]);
    renderItems();

    expect(await screen.findByText('GitHub')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Password generator' })).not.toBeInTheDocument();
  });

  it('shows skeleton rows while loading', async () => {
    serve([login('GitHub')]);
    renderItems();

    expect(screen.getByLabelText('Loading items')).toHaveAttribute('aria-busy', 'true');
    expect(await screen.findByText('GitHub')).toBeInTheDocument();
    expect(screen.queryByLabelText('Loading items')).not.toBeInTheDocument();
  });

  it('shows the first-run screen when there are no items', async () => {
    serve([]);
    renderItems();

    expect(await screen.findByRole('heading', { name: 'Add your first item' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add item' })).toHaveAttribute('href', '/items/new');
    expect(screen.getByRole('button', { name: 'Import (coming later)' })).toBeDisabled();
    expect(screen.getByRole('link', { name: /Create a family/ })).toHaveAttribute(
      'href',
      '/families/new',
    );
    expect(screen.getByRole('link', { name: /Create a shared vault/ })).toHaveAttribute(
      'href',
      '/vaults/new',
    );
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('searches titles, usernames, websites and notes without caring about case', async () => {
    serve([
      login('ING Bank', { urls: ['homebank.ing.ro'], notes: 'Token in the desk drawer' }),
      login('GitHub', { username: 'cvana' }),
      login('Netflix'),
    ]);
    const { user } = renderItems();
    const search = await screen.findByRole('searchbox', { name: 'Search items' });

    await user.type(search, 'BANK');
    await waitFor(() => expect(titles()).toEqual(['ING Bank']));

    await user.clear(search);
    await user.type(search, 'cvana');
    await waitFor(() => expect(titles()).toEqual(['GitHub']));

    await user.clear(search);
    await user.type(search, 'homebank');
    await waitFor(() => expect(titles()).toEqual(['ING Bank']));

    await user.clear(search);
    await user.type(search, 'drawer');
    await waitFor(() => expect(titles()).toEqual(['ING Bank']));

    await user.clear(search);
    await waitFor(() => expect(titles()).toHaveLength(3));
  });

  it('says so when nothing matches and never searches passwords', async () => {
    serve([login('GitHub', { password: 'hunter2-secret' })]);
    const { user } = renderItems();

    await user.type(await screen.findByRole('searchbox'), 'hunter2');

    expect(await screen.findByRole('heading', { name: 'No items match "hunter2"' })).toBeVisible();
    expect(
      screen.getByText('Search looks at titles, usernames, websites and notes.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Items' })).not.toBeInTheDocument();
  });

  it('keeps up with 200 items while typing', async () => {
    serve(Array.from({ length: 200 }, (_, i) => login(`Account ${String(i).padStart(3, '0')}`)));
    const { user } = renderItems();
    const search = await screen.findByRole('searchbox');
    await waitFor(() => expect(titles()).toHaveLength(200));

    await user.type(search, 'account 15');
    await waitFor(() => expect(titles()).toHaveLength(12));
    expect(titles()[0]).toBe('Account 015');
    await user.type(search, '7');
    await waitFor(() => expect(titles()).toEqual(['Account 157']));
  });

  it('filters by vault from the URL and from the vault menu', async () => {
    serve([login('GitHub')], [login('Home Wi-Fi')]);
    const { user } = renderItems(`/items?vault=${SHARED_VAULT_ID}`);

    await waitFor(() => expect(titles()).toEqual(['Home Wi-Fi']));
    await user.click(screen.getByRole('button', { name: 'Vault filter: Family' }));
    await user.click(screen.getByRole('menuitem', { name: 'All vaults' }));
    await waitFor(() => expect(titles()).toEqual(['GitHub', 'Home Wi-Fi']));

    await user.click(screen.getByRole('button', { name: 'Vault filter: All vaults' }));
    await user.click(screen.getByRole('menuitem', { name: 'My vault' }));
    await waitFor(() => expect(titles()).toEqual(['GitHub']));
  });

  it('marks a damaged item and keeps the others usable', async () => {
    const records = serve([login('GitHub'), login('Netflix')]);
    const bytes = fromBase64(records[0].encryptedPayload);
    bytes[bytes.length - 20] ^= 0xff;
    setMockItems([{ ...records[0], encryptedPayload: toBase64(bytes) }, records[1]]);
    renderItems();

    expect(await screen.findByText('Netflix')).toBeInTheDocument();
    expect(titles()).toContain('Netflix');
    expect(screen.queryByText('GitHub')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /This item can't be opened/ })).toHaveAttribute(
      'href',
      expect.stringContaining(records[0].id),
    );
  });

  it('copies a password from the list', async () => {
    serve([login('GitHub')]);
    const { user } = renderItems();

    await user.click(await screen.findByRole('button', { name: 'Copy password for GitHub' }));

    expect(await navigator.clipboard.readText()).toBe('pw-GitHub');
    expect(await screen.findByText(/^Copied\. Clears in 30 s/)).toBeInTheDocument();
  });

  it('keeps decrypted data out of the Redux store', async () => {
    serve([login('GitHub', { password: 'very-secret-pw' })]);
    const { store } = renderItems();
    await screen.findByText('GitHub');

    const state = JSON.stringify(store.getState());
    expect(state).not.toContain('GitHub');
    expect(state).not.toContain('very-secret-pw');
    expect(state).not.toContain('github@example.com');
  });
});

describe('Items (folders)', () => {
  const BANKING_ID = 'abababab-0000-4000-8000-000000000001';
  const CARDS_ID = 'abababab-0000-4000-8000-000000000002';

  const serveFolders = () => {
    const mine = makeTestVault({ id: TEST_VAULT_ID, name: 'My vault', type: 'Personal' });
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [mine.vault] });
    const records = [login('Bank'), login('Visa'), login('Netflix')].map((payload) =>
      serverItem(encryptNewItem(mine.vault, payload).request),
    );
    setMockFolders([
      serverFolder(mine.vault, BANKING_ID, 'Banking'),
      serverFolder(mine.vault, CARDS_ID, 'Cards', BANKING_ID),
    ]);
    setMockItems([
      { ...records[0], folderId: BANKING_ID },
      { ...records[1], folderId: CARDS_ID },
      records[2],
    ]);
  };

  it('filters by folder from the URL, sub-folders included, and from the folder menu', async () => {
    serveFolders();
    const { user } = renderItems(`/items?folder=${BANKING_ID}`);

    await waitFor(() => expect(titles()).toEqual(['Bank', 'Visa']));

    await user.click(screen.getByRole('button', { name: 'Folder: Banking' }));
    await user.click(screen.getByRole('menuitem', { name: 'Cards' }));
    await waitFor(() => expect(titles()).toEqual(['Visa']));

    await user.click(screen.getByRole('button', { name: 'Folder: Banking / Cards' }));
    await user.click(screen.getByRole('menuitem', { name: 'All folders' }));
    await waitFor(() => expect(titles()).toEqual(['Bank', 'Netflix', 'Visa']));
  });

  it('ignores a folder of another vault in the URL', async () => {
    serveFolders();
    renderItems('/items?folder=00000000-0000-4000-8000-000000000009');

    await waitFor(() => expect(titles()).toEqual(['Bank', 'Netflix', 'Visa']));
  });

  it('deletes the open folder: its items move up and the list shows the parent', async () => {
    serveFolders();
    const { user } = renderItems(`/items?folder=${CARDS_ID}`);
    await waitFor(() => expect(titles()).toEqual(['Visa']));

    await user.click(screen.getByRole('button', { name: 'Folder actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete folder' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete folder' }),
    );

    await waitFor(() => expect(titles()).toEqual(['Bank', 'Visa']));
    expect(screen.getByRole('button', { name: 'Folder: Banking' })).toBeInTheDocument();
    expect(getMockItems().find((item) => item.folderId === CARDS_ID)).toBeUndefined();
  });
});

describe('Items', () => {
  const open = (route: (id: string) => string, payloads = [login('GitHub')]) => {
    const records = serve(payloads, [login('Home Wi-Fi')]);
    const wanted = records[0];
    return { wanted, ...renderItems(route(wanted.id)) };
  };

  it('says which member of a shared vault edited the item last', async () => {
    const records = serve([], [login('Home Wi-Fi')]);
    const edited = { ...records[0], updatedByUserId: TEST_OTHER_USER_ID };
    setMockItems([edited]);
    setMockVaultMembers(SHARED_VAULT_ID, [
      {
        userId: TEST_OTHER_USER_ID,
        email: 'ana@example.com',
        displayName: 'Ana Vana',
        permission: 'Edit',
        status: 'Active',
        invitedByUserId: TEST_OTHER_USER_ID,
        expiresAt: null,
      },
    ]);

    renderItems(`/items/${edited.id}`);

    expect(await screen.findByText(/^Edited .* by Ana Vana$/)).toBeInTheDocument();
  });

  it('shows the item as a detail page with a back arrow, masked secrets, reveal and copy', async () => {
    const { user } = open(
      (id) => `/items/${id}`,
      [login('GitHub', { urls: ['github.com'], notes: 'Work account' })],
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'GitHub' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/items');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Password hidden' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'github.com' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
    expect(screen.getByText('Work account')).toBeInTheDocument();
    expect(screen.getByText('My vault')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show Password' }));
    expect(document.body.textContent).toContain('pw-GitHub');
    await user.click(screen.getByRole('button', { name: 'Copy Password' }));
    expect(await navigator.clipboard.readText()).toBe('pw-GitHub');
  });

  it('keeps the vault filter when going back', async () => {
    const records = serve([login('GitHub')], [login('Home Wi-Fi')]);
    renderItems(`/items/${records[1].id}?vault=${SHARED_VAULT_ID}`);

    expect(await screen.findByRole('heading', { level: 1, name: 'Home Wi-Fi' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute(
      'href',
      `/items?vault=${SHARED_VAULT_ID}`,
    );
  });

  it('says so when the item does not exist', async () => {
    serve([login('GitHub')]);
    renderItems('/items/00000000-0000-4000-8000-000000000000');

    expect(await screen.findByRole('heading', { name: "We can't find this item" })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to all items' })).toHaveAttribute(
      'href',
      '/items',
    );
  });

  it('lg: shows the list and the open item side by side with the item highlighted', async () => {
    await page.viewport(1400, 900);
    const { wanted, user } = open((id) => `/items/${id}`);

    expect(await screen.findByRole('heading', { level: 2, name: 'GitHub' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'All items' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Back' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /GitHub/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /Home Wi-Fi/ })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('searchbox')).toBeVisible();

    await user.click(screen.getByRole('link', { name: /Home Wi-Fi/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Home Wi-Fi' })).toBeVisible();
    expect(wanted.id).toBeTruthy();
  });

  it('lg: asks to select an item when none is open', async () => {
    await page.viewport(1400, 900);
    serve([login('GitHub')], [login('Home Wi-Fi')]);
    renderItems();

    expect(await screen.findByText('Select an item to see its details')).toBeVisible();
    expect(
      await screen.findByText('2 items in your vaults, decrypted on this device only.'),
    ).toBeVisible();
  });

  it('does not keep a revealed secret when another item is opened', async () => {
    await page.viewport(1400, 900);
    const records = serve([login('GitHub'), login('Netflix')]);
    const { user } = renderItems(`/items/${records[0].id}`);

    await user.click(await screen.findByRole('button', { name: 'Show Password' }));
    expect(document.body.textContent).toContain('pw-GitHub');

    await user.click(screen.getByRole('link', { name: /Netflix/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Netflix' })).toBeVisible();
    expect(screen.getByRole('img', { name: 'Password hidden' })).toBeInTheDocument();
  });
});

describe('Items (trash)', () => {
  const openGitHub = (route: (id: string) => string = (id) => `/items/${id}`) => {
    const records = serve([login('GitHub'), login('Netflix')]);
    return { wanted: records[0], ...renderItems(route(records[0].id)) };
  };

  const moveToTrash = async (user: ReturnType<typeof renderItems>['user']) => {
    await user.click(await screen.findByRole('button', { name: 'More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to trash' }));
  };

  it('asks first, moves the item to the trash, returns to the list and offers Undo', async () => {
    const { wanted, user } = openGitHub();

    await moveToTrash(user);
    expect(
      await screen.findByText(/Move “GitHub” to the trash\? You can restore it from the trash/),
    ).toBeInTheDocument();
    expect(getMockItems().find((i) => i.id === wanted.id)?.deletedAt).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Move to trash' }));

    expect(await screen.findByText('Moved to the trash.')).toBeInTheDocument();
    expect(getMockItems().find((i) => i.id === wanted.id)?.deletedAt).not.toBeNull();
    expect(await screen.findByRole('heading', { level: 1, name: 'All items' })).toBeInTheDocument();
    await waitFor(() => expect(titles()).toEqual(['Netflix']));

    await user.click(screen.getByRole('button', { name: 'Undo' }));

    expect(await screen.findByText('Item restored.')).toBeInTheDocument();
    expect(getMockItems().find((i) => i.id === wanted.id)?.deletedAt).toBeNull();
    await waitFor(() => expect(titles()).toEqual(['GitHub', 'Netflix']));
  });

  it('leaves the item alone when the confirmation is cancelled', async () => {
    const { wanted, user } = openGitHub();

    await moveToTrash(user);
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(getMockItems().find((i) => i.id === wanted.id)?.deletedAt).toBeNull();
    expect(await screen.findByRole('heading', { level: 1, name: 'GitHub' })).toBeInTheDocument();
  });

  it('lg: trashes the open item from the right pane and clears it', async () => {
    await page.viewport(1400, 900);
    const { wanted, user } = openGitHub();
    await screen.findByRole('heading', { level: 2, name: 'GitHub' });

    await moveToTrash(user);
    await user.click(screen.getByRole('button', { name: 'Move to trash' }));

    expect(await screen.findByText('Moved to the trash.')).toBeInTheDocument();
    expect(await screen.findByText('Select an item to see its details')).toBeVisible();
    expect(getMockItems().find((i) => i.id === wanted.id)?.deletedAt).not.toBeNull();
  });

  it('reports a failure and keeps the item', async () => {
    server.use(
      http.delete(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id`, () =>
        HttpResponse.json({ isValid: false }, { status: 403 }),
      ),
    );
    const { user } = openGitHub();

    await moveToTrash(user);
    await user.click(screen.getByRole('button', { name: 'Move to trash' }));

    expect(await screen.findByText(/You can't change this item any more/)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'GitHub' })).toBeInTheDocument();
  });

  it('does not offer the trash to a member who can only view the vault', async () => {
    const view = makeTestVault({ id: SHARED_VAULT_ID, name: 'Family', permission: 'View' });
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [view.vault] });
    const record = serverItem(encryptNewItem(view.vault, login('Home Wi-Fi')).request);
    setMockItems([record]);
    const { user } = renderItems(`/items/${record.id}`);

    await user.click(await screen.findByRole('button', { name: 'More actions' }));

    expect(await screen.findByRole('menuitem', { name: 'History' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Move to trash' })).not.toBeInTheDocument();
  });

  it('opens the trash from the app bar below the desktop layout only', async () => {
    serve([login('GitHub')]);
    renderItems();

    expect(await screen.findByRole('link', { name: 'Trash' })).toHaveAttribute(
      'href',
      '/items/trash',
    );
  });

  it('lg: leaves the trash to the navigation drawer', async () => {
    await page.viewport(1400, 900);
    serve([login('GitHub')]);
    renderItems();

    expect(await screen.findByText('GitHub')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Trash' })).not.toBeInTheDocument();
  });
});

describe('Items (favorites)', () => {
  const serveFavorites = () => {
    const records = serve([login('GitHub'), login('Netflix')], [login('Home Wi-Fi')]).map(
      (record, index) => ({ ...record, isFavorite: index !== 1 }),
    );
    setMockItems(records);
    return records;
  };

  const favoriteOnServer = (id: string) =>
    getMockItems().find((item) => item.id === id)?.isFavorite;

  it('lists only the favorites of every vault with the favorites filter, and the chip clears it', async () => {
    serveFavorites();
    const { user } = renderItems('/items?filter=favorites');

    expect(await screen.findByText('GitHub')).toBeInTheDocument();
    expect(titles()).toEqual(['GitHub', 'Home Wi-Fi']);
    const chip = screen.getByRole('button', { name: 'Favorites' });
    expect(chip).toHaveAttribute('aria-pressed', 'true');

    await user.click(chip);
    expect(await screen.findByText('Netflix')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Favorites' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('md: groups the favorites first and stars a row at once', async () => {
    await page.viewport(1000, 900);
    const records = serveFavorites();
    const { user } = renderItems();

    expect(await screen.findByText('Netflix')).toBeInTheDocument();
    expect(titles()).toEqual(['GitHub', 'Home Wi-Fi', 'GitHub', 'Home Wi-Fi', 'Netflix']);
    expect(screen.queryByRole('button', { name: 'Favorites' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add Netflix to favorites' }));
    expect(
      await screen.findAllByRole('button', { name: 'Remove Netflix from favorites' }),
    ).toHaveLength(2);
    await waitFor(() => expect(favoriteOnServer(records[1].id)).toBe(true));
    expect(screen.queryByLabelText('Loading items')).not.toBeInTheDocument();
  });

  it('the star in the app bar and the menu entry add and remove the favorite', async () => {
    const records = serveFavorites();
    const { user } = renderItems(`/items/${records[1].id}`);

    await user.click(await screen.findByRole('button', { name: 'Add to favorites' }));
    expect(
      await screen.findByRole('button', { name: 'Remove from favorites' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(favoriteOnServer(records[1].id)).toBe(true));

    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Remove from favorites' }));
    expect(await screen.findByRole('button', { name: 'Add to favorites' })).toBeInTheDocument();
    await waitFor(() => expect(favoriteOnServer(records[1].id)).toBe(false));
  });

  it('takes the star back and says why when it cannot be saved', async () => {
    server.use(
      http.put(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id/favorite`, () =>
        HttpResponse.json(null, { status: 500 }),
      ),
    );
    const records = serveFavorites();
    const { user } = renderItems(`/items/${records[1].id}`);

    await user.click(await screen.findByRole('button', { name: 'Add to favorites' }));

    expect(
      await screen.findByText("Your favorite couldn't be saved. Try again."),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to favorites' })).toBeInTheDocument();
    expect(favoriteOnServer(records[1].id)).toBe(false);
  });

  it('lg: stars the open item from the right pane', async () => {
    await page.viewport(1400, 900);
    const records = serveFavorites();
    const { user } = renderItems(`/items/${records[1].id}`);

    expect(await screen.findByRole('heading', { level: 2, name: 'Netflix' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Add to favorites' }));
    expect(
      await screen.findByRole('button', { name: 'Remove from favorites' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(favoriteOnServer(records[1].id)).toBe(true));
  });
});
