import { act, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';

import { aadItem, aadItemKey, decrypt, decryptJson, fromBase64, keyRing } from '~/crypto';
import {
  encryptItemEdit,
  encryptNewItem,
  type ItemPayload,
  type ItemPayloadInput,
  VaultDataLayout,
} from '~/features/VaultData';
import { type AccountKeysResponse, type ItemResponse } from '~/store';
import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { serverFolder } from '~/test/folders';
import { setMockServerAccount } from '~/test/handlers/account';
import { setMockFolders } from '~/test/handlers/folders';
import { getMockItems, setMockItems } from '~/test/handlers/items';
import { makeTestVault, serverItem, type TestVault } from '~/test/items';
import { server } from '~/test/server';

import { Items } from '../../Items';
import { EditItem } from '../component';

const WORK_VAULT_ID = '99887766-5544-4332-8110-ffeeddccbbaa';
const FAMILY_VAULT_ID = '55555555-6666-4777-8888-999999999999';

beforeEach(async () => {
  await unlockTestKeyRing();
});

afterEach(async () => {
  keyRing.lock();
  await page.viewport(414, 896);
});

const netflix: ItemPayloadInput = {
  type: 'login',
  title: 'Netflix',
  username: 'family@example.com',
  password: 'old-password',
  urls: ['netflix.com'],
  notes: 'Family plan',
};

function serve(items: ItemPayloadInput[] = [], { extraVaults = true } = {}) {
  const mine = makeTestVault({ id: TEST_VAULT_ID, name: 'My vault', type: 'Personal' });
  const work = makeTestVault({ id: WORK_VAULT_ID, name: 'Work', permission: 'Edit' });
  const family = makeTestVault({ id: FAMILY_VAULT_ID, name: 'Family', permission: 'View' });
  setMockServerAccount({
    keys: {} as AccountKeysResponse,
    vaults: extraVaults ? [mine.vault, work.vault, family.vault] : [mine.vault],
  });

  const records = items.map((payload) => serverItem(encryptNewItem(mine.vault, payload).request));
  setMockItems(records);
  return { mine, work, family, records };
}

const renderEditor = (route: string) =>
  renderWithProviders(
    <Routes>
      <Route element={<VaultDataLayout />}>
        <Route path="/items/new" element={<EditItem />} />
        <Route path="/items/:itemId/edit" element={<EditItem />} />
        <Route path="/items/:itemId" element={<h1>Item details stub</h1>} />
        <Route path="/items" element={<h1>Items stub</h1>} />
      </Route>
    </Routes>,
    { route, preloadedState: { auth: { status: 'signedIn' } } },
  );

const openStored = ({ vaultKey }: TestVault, record: ItemResponse) => {
  const itemKey = decrypt(
    vaultKey,
    fromBase64(record.encryptedItemKey),
    aadItemKey(record.vaultId, record.id, record.itemKeyVaultKeyVersion),
  );
  return decryptJson<ItemPayload>(
    itemKey,
    fromBase64(record.encryptedPayload),
    aadItem(record.id, record.revision),
  );
};

const title = () => screen.getByLabelText(/^Title/);
const saveButton = () => screen.getByRole('button', { name: 'Save item' });

describe('EditItem: new item', () => {
  it('creates a login with two websites and a hidden custom field, encrypted on this device', async () => {
    const { mine } = serve([], { extraVaults: false });
    const { user } = renderEditor('/items/new');

    await user.type(await screen.findByLabelText(/^Title/), 'Spotify Family');
    await user.type(screen.getByLabelText('Username or email'), 'cosmin@example.com');
    await user.type(screen.getByLabelText('Password'), 'u8#Tq2!vZr6@Lm4pXe');
    await user.type(screen.getByLabelText('Website'), 'https://www.spotify.com');
    await user.click(screen.getByRole('button', { name: 'Add website' }));
    await user.type(screen.getAllByLabelText('Website')[1], 'accounts.spotify.com');
    await user.type(screen.getByLabelText('Notes'), 'Billing day is the 3rd.');

    await user.click(screen.getByRole('button', { name: 'Add field' }));
    await user.type(screen.getByLabelText('Label'), 'Security answer');
    await user.click(screen.getByRole('button', { name: 'Hidden field' }));
    await user.type(screen.getByLabelText('Value'), 'blue-harbor-1998');
    await user.click(saveButton());

    expect(await screen.findByRole('heading', { name: 'Item details stub' })).toBeVisible();
    const [stored] = getMockItems();
    expect(getMockItems()).toHaveLength(1);
    expect(stored.vaultId).toBe(TEST_VAULT_ID);
    expect(stored.revision).toBe(1);
    expect(JSON.stringify(stored)).not.toContain('Spotify');
    expect(JSON.stringify(stored)).not.toContain('blue-harbor');
    expect(openStored(mine, stored)).toEqual({
      type: 'login',
      title: 'Spotify Family',
      username: 'cosmin@example.com',
      password: 'u8#Tq2!vZr6@Lm4pXe',
      urls: ['https://www.spotify.com', 'accounts.spotify.com'],
      notes: 'Billing day is the 3rd.',
      customFields: [{ name: 'Security answer', value: 'blue-harbor-1998', hidden: true }],
      totpSecret: null,
    });
  });

  it('asks for a title and does not send anything while the form is invalid', async () => {
    serve();
    const { user } = renderEditor('/items/new');

    await user.click(await screen.findByRole('button', { name: 'Save item' }));

    expect(await screen.findByText('Enter a title.')).toBeVisible();
    await user.type(title(), 'Router');
    await user.click(screen.getByRole('button', { name: 'Add field' }));
    await user.type(screen.getByLabelText('Value'), 'admin');
    await user.click(saveButton());

    expect(await screen.findByText('Give this field a label.')).toBeVisible();
    expect(getMockItems()).toHaveLength(0);
  });

  it('adds, hides and removes custom fields and websites', async () => {
    serve();
    const { user } = renderEditor('/items/new');
    await screen.findByLabelText(/^Title/);

    await user.click(screen.getByRole('button', { name: 'Add field' }));
    await user.click(screen.getByRole('button', { name: 'Add field' }));
    expect(screen.getAllByRole('group', { name: /^Custom field/ })).toHaveLength(2);

    const first = screen.getByRole('group', { name: 'Custom field 1' });
    const hidden = within(first).getByRole('button', { name: 'Hidden field' });
    expect(hidden).toHaveAttribute('aria-pressed', 'false');
    expect(within(first).getByLabelText('Value')).toHaveAttribute('type', 'text');
    await user.click(hidden);
    expect(within(first).getByLabelText('Value')).toHaveAttribute('type', 'password');
    await user.click(within(first).getByRole('button', { name: 'Show password' }));
    expect(within(first).getByLabelText('Value')).toHaveAttribute('type', 'text');

    await user.click(within(first).getByRole('button', { name: 'Remove field' }));
    expect(screen.getAllByRole('group', { name: /^Custom field/ })).toHaveLength(1);

    expect(screen.queryByRole('button', { name: 'Remove website' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add website' }));
    expect(screen.getAllByLabelText('Website')).toHaveLength(2);
    await user.click(screen.getAllByRole('button', { name: 'Remove website' })[0]);
    expect(screen.getAllByLabelText('Website')).toHaveLength(1);
  });

  it('shows how strong the password is', async () => {
    serve();
    const { user } = renderEditor('/items/new');

    const meter = await screen.findByRole('meter', { name: 'Password strength' });
    expect(meter).toHaveAttribute('aria-valuenow', '0');
    await user.type(screen.getByLabelText('Password'), 'Velvet-Comet-Juniper-41');

    await waitFor(() => expect(meter).toHaveAttribute('aria-valuenow', '4'));
  });

  it('fills the password from the generator dialog and updates the strength meter', async () => {
    serve();
    const { user } = renderEditor('/items/new');
    const meter = await screen.findByRole('meter', { name: 'Password strength' });
    expect(meter).toHaveAttribute('aria-valuenow', '0');

    await user.click(screen.getByRole('button', { name: 'Generate password' }));
    const dialog = await screen.findByRole('dialog', { name: 'Password generator' });
    const generated = within(dialog).getByRole('group', { name: 'Generated password' }).textContent;
    await user.click(within(dialog).getByRole('button', { name: 'Use password' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const field = screen.getByLabelText('Password');
    expect(field).toHaveValue(generated);
    await waitFor(() => expect(meter).toHaveAttribute('aria-valuenow', '4'));
  });

  it('leaves the password alone when the generator dialog is closed without using it', async () => {
    serve();
    const { user } = renderEditor('/items/new');
    await user.type(await screen.findByLabelText('Password'), 'typed-by-hand');

    await user.click(screen.getByRole('button', { name: 'Generate password' }));
    const dialog = await screen.findByRole('dialog', { name: 'Password generator' });
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Password')).toHaveValue('typed-by-hand');
  });

  it('saves the generated password, encrypted on this device', async () => {
    const { mine } = serve([], { extraVaults: false });
    const { user } = renderEditor('/items/new');
    await user.type(await screen.findByLabelText(/^Title/), 'Generated login');

    await user.click(screen.getByRole('button', { name: 'Generate password' }));
    const dialog = await screen.findByRole('dialog', { name: 'Password generator' });
    const generated = within(dialog).getByRole('group', {
      name: 'Generated password',
    }).textContent;
    await user.click(within(dialog).getByRole('button', { name: 'Use password' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(saveButton());

    expect(await screen.findByRole('heading', { name: 'Item details stub' })).toBeVisible();
    const [stored] = getMockItems();
    expect(JSON.stringify(stored)).not.toContain(generated);
    expect(openStored(mine, stored)).toMatchObject({ password: generated });
  });

  it('offers the fields of the chosen type and keeps nothing of the others', async () => {
    const { mine } = serve();
    const { user } = renderEditor('/items/new');
    await user.type(await screen.findByLabelText(/^Title/), 'Visa');
    await user.type(screen.getByLabelText('Password'), 'typed-before-switching');

    await user.click(screen.getByRole('button', { name: 'Card' }));

    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Website')).not.toBeInTheDocument();
    const rows = screen.getAllByRole('group', { name: /^Custom field/ });
    expect(within(rows[1]).getByLabelText('Label')).toHaveValue('Card number');
    expect(within(rows[1]).getByLabelText('Value')).toHaveAttribute('type', 'password');
    expect(within(rows[0]).getByLabelText('Value')).toHaveAttribute('type', 'text');

    await user.type(within(rows[1]).getByLabelText('Value'), '4111 1111 1111 1111');
    await user.click(saveButton());

    await screen.findByRole('heading', { name: 'Item details stub' });
    expect(openStored(mine, getMockItems()[0])).toMatchObject({
      type: 'card',
      title: 'Visa',
      username: '',
      password: '',
      urls: [],
      customFields: [{ name: 'Card number', value: '4111 1111 1111 1111', hidden: true }],
    });
  });

  it('takes the card template away again when nothing was typed into it', async () => {
    serve();
    const { user } = renderEditor('/items/new');
    await screen.findByLabelText(/^Title/);

    await user.click(screen.getByRole('button', { name: 'Card' }));
    expect(screen.getAllByRole('group', { name: /^Custom field/ })).toHaveLength(4);
    await user.click(screen.getByRole('button', { name: 'Secure note' }));

    expect(screen.queryByRole('group', { name: /^Custom field/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Username or email')).not.toBeInTheDocument();
  });
});

describe('EditItem: vault picker', () => {
  const vaultOptions = async (user: ReturnType<typeof renderEditor>['user']) => {
    await user.click(await screen.findByRole('combobox', { name: 'Vault' }));
    const options = screen.getAllByRole('option').map((option) => option.textContent);
    await user.keyboard('{Escape}');
    return options;
  };

  it('only offers vaults where the user can add items', async () => {
    serve();
    const { user } = renderEditor('/items/new');

    expect(await vaultOptions(user)).toEqual(['My vault', 'Work']);
  });

  it('defaults to My vault, or to the vault in the link when it is writable', async () => {
    serve();
    const first = renderEditor('/items/new');
    expect(await screen.findByRole('combobox', { name: 'Vault' })).toHaveTextContent('My vault');
    first.unmount();

    const second = renderEditor(`/items/new?vault=${WORK_VAULT_ID}`);
    expect(await screen.findByRole('combobox', { name: 'Vault' })).toHaveTextContent('Work');
    second.unmount();

    renderEditor(`/items/new?vault=${FAMILY_VAULT_ID}`);
    expect(await screen.findByRole('combobox', { name: 'Vault' })).toHaveTextContent('My vault');
  });

  it('saves into the chosen vault, wrapping the item key under that vault', async () => {
    const { work } = serve();
    const { user } = renderEditor('/items/new');
    await user.type(await screen.findByLabelText(/^Title/), 'Printer');

    await user.click(screen.getByRole('combobox', { name: 'Vault' }));
    await user.click(screen.getByRole('option', { name: 'Work' }));
    expect(screen.getByText('Everyone with access to this vault can see it.')).toBeVisible();
    await user.click(saveButton());

    await screen.findByRole('heading', { name: 'Item details stub' });
    const [stored] = getMockItems();
    expect(stored.vaultId).toBe(WORK_VAULT_ID);
    expect(openStored(work, stored).title).toBe('Printer');
  });

  it('says so when there is no vault the user can add items to', async () => {
    const family = makeTestVault({ id: FAMILY_VAULT_ID, name: 'Family', permission: 'View' });
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [family.vault] });
    renderEditor('/items/new');

    expect(await screen.findByRole('heading', { name: "You can't add items here" })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Save item' })).not.toBeInTheDocument();
  });
});

describe('EditItem: folder picker', () => {
  const BANKING_ID = 'abababab-0000-4000-8000-000000000001';
  const CARDS_ID = 'abababab-0000-4000-8000-000000000002';
  const PROJECTS_ID = 'abababab-0000-4000-8000-000000000003';

  const serveFolders = (items: ItemPayloadInput[] = []) => {
    const served = serve(items);
    setMockFolders([
      serverFolder(served.mine.vault, BANKING_ID, 'Banking'),
      serverFolder(served.mine.vault, CARDS_ID, 'Cards', BANKING_ID),
      serverFolder(served.work.vault, PROJECTS_ID, 'Projects'),
    ]);
    return served;
  };

  const folderOptions = async (user: ReturnType<typeof renderEditor>['user']) => {
    await user.click(await screen.findByRole('combobox', { name: 'Folder' }));
    const options = screen.getAllByRole('option').map((option) => option.textContent);
    await user.keyboard('{Escape}');
    return options;
  };

  it('offers only the folders of the chosen vault, and forgets the folder when the vault changes', async () => {
    serveFolders();
    const { user } = renderEditor(`/items/new?folder=${CARDS_ID}`);

    expect(await screen.findByRole('combobox', { name: 'Folder' })).toHaveTextContent('Cards');
    expect(await folderOptions(user)).toEqual(['No folder', 'Banking', 'Cards']);

    await user.click(screen.getByRole('combobox', { name: 'Vault' }));
    await user.click(screen.getByRole('option', { name: 'Work' }));
    expect(screen.getByRole('combobox', { name: 'Folder' })).toHaveTextContent('No folder');
    expect(await folderOptions(user)).toEqual(['No folder', 'Projects']);
  });

  it('ignores a folder in the link that is not in the chosen vault', async () => {
    serveFolders();
    renderEditor(`/items/new?folder=${PROJECTS_ID}`);

    expect(await screen.findByRole('combobox', { name: 'Vault' })).toHaveTextContent('My vault');
    expect(screen.getByRole('combobox', { name: 'Folder' })).toHaveTextContent('No folder');
  });

  it('saves a new item into the chosen folder', async () => {
    serveFolders();
    const { user } = renderEditor(`/items/new?vault=${WORK_VAULT_ID}`);
    await user.type(await screen.findByLabelText(/^Title/), 'Roadmap');

    await user.click(screen.getByRole('combobox', { name: 'Folder' }));
    await user.click(screen.getByRole('option', { name: 'Projects' }));
    await user.click(saveButton());

    await screen.findByRole('heading', { name: 'Item details stub' });
    expect(getMockItems()[0]).toMatchObject({ vaultId: WORK_VAULT_ID, folderId: PROJECTS_ID });
  });

  it('moves an existing item to another folder of its vault', async () => {
    const { records } = serveFolders([netflix]);
    setMockItems([{ ...records[0], folderId: BANKING_ID }]);
    const { user } = renderEditor(`/items/${records[0].id}/edit`);

    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Folder' })).toHaveTextContent('Banking'),
    );
    await user.click(screen.getByRole('combobox', { name: 'Folder' }));
    await user.click(screen.getByRole('option', { name: 'Cards' }));
    await user.click(saveButton());
    await screen.findByRole('heading', { name: 'Item details stub' });
    expect(getMockItems()[0].folderId).toBe(CARDS_ID);
  });

  it('takes an item out of every folder', async () => {
    const { records } = serveFolders([netflix]);
    setMockItems([{ ...records[0], folderId: CARDS_ID }]);
    const { user } = renderEditor(`/items/${records[0].id}/edit`);

    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: 'Folder' })).toHaveTextContent('Cards'),
    );
    await user.click(screen.getByRole('combobox', { name: 'Folder' }));
    await user.click(screen.getByRole('option', { name: 'No folder' }));
    await user.click(saveButton());
    await screen.findByRole('heading', { name: 'Item details stub' });
    expect(getMockItems()[0].folderId).toBeNull();
  });

  it('explains a folder that was deleted while the form was open', async () => {
    serveFolders();
    server.use(
      http.post(`${MOCK_BASE_URL}/vaults/:vaultId/items`, () =>
        HttpResponse.json({ isValid: false, errors: { FolderId: ['Gone.'] } }, { status: 400 }),
      ),
    );
    const { user } = renderEditor(`/items/new?folder=${BANKING_ID}`);
    await user.type(await screen.findByLabelText(/^Title/), 'Bank');
    await user.click(saveButton());

    expect(
      await screen.findByText(
        'That folder no longer exists. Choose another folder and save again.',
      ),
    ).toBeVisible();
  });
});

describe('EditItem: save failures', () => {
  const fillAndSave = async (user: ReturnType<typeof renderEditor>['user']) => {
    await user.type(await screen.findByLabelText(/^Title/), 'Router');
    await user.click(saveButton());
  };

  it('reports a failed save and keeps what was typed', async () => {
    serve();
    server.use(
      http.post(
        `${MOCK_BASE_URL}/vaults/:vaultId/items`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    const { user } = renderEditor('/items/new');

    await fillAndSave(user);

    expect(await screen.findByText(/We couldn't save the item/)).toBeVisible();
    expect(title()).toHaveValue('Router');
    expect(saveButton()).toBeEnabled();
  });

  it('explains a refusal', async () => {
    serve();
    server.use(
      http.post(
        `${MOCK_BASE_URL}/vaults/:vaultId/items`,
        () => new HttpResponse(null, { status: 403 }),
      ),
    );
    const { user } = renderEditor('/items/new');

    await fillAndSave(user);

    expect(await screen.findByText("You can't save items in this vault any more.")).toBeVisible();
  });

  it('wraps the item key under the new vault key when the vault was rotated meanwhile, then saves', async () => {
    serve();
    let attempts = 0;
    server.use(
      http.post(
        `${MOCK_BASE_URL}/vaults/:vaultId/items`,
        () => {
          attempts += 1;
          return HttpResponse.json(
            {
              isValid: false,
              errors: {
                ItemKeyVaultKeyVersion: ['The vault key changed. Reload the vault and try again.'],
              },
            },
            { status: 400 },
          );
        },
        { once: true },
      ),
    );
    const { user } = renderEditor('/items/new');

    await fillAndSave(user);

    expect(await screen.findByRole('heading', { name: 'Item details stub' })).toBeVisible();
    expect(attempts).toBe(1);
    expect(getMockItems()).toHaveLength(1);
  });
});

describe('EditItem: existing item', () => {
  it('opens the item with its values, keeps it in its vault and saves a new revision with the same item key', async () => {
    const { mine, records } = serve([netflix]);
    const original = records[0];
    const { user } = renderEditor(`/items/${original.id}/edit`);

    expect(await screen.findByLabelText(/^Title/)).toHaveValue('Netflix');
    expect(screen.getByLabelText('Username or email')).toHaveValue('family@example.com');
    expect(screen.getByLabelText('Website')).toHaveValue('netflix.com');
    expect(screen.getByLabelText('Notes')).toHaveValue('Family plan');
    expect(screen.getByRole('combobox', { name: 'Vault' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Edit item' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute(
      'href',
      `/items/${original.id}`,
    );

    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'new-password-9');
    await user.click(saveButton());

    expect(await screen.findByRole('heading', { name: 'Item details stub' })).toBeVisible();
    const [stored] = getMockItems();
    expect(stored.revision).toBe(2);
    expect(stored.rowVersion).not.toBe(original.rowVersion);
    expect(stored.encryptedItemKey).toBe(original.encryptedItemKey);
    expect(openStored(mine, stored)).toMatchObject({
      title: 'Netflix',
      password: 'new-password-9',
      notes: 'Family plan',
    });
  });

  it('keeps an authenticator key the form cannot show', async () => {
    const { mine, records } = serve([{ ...netflix, totpSecret: 'JBSWY3DPEHPK3PXP' }]);
    const { user } = renderEditor(`/items/${records[0].id}/edit`);

    await user.type(await screen.findByLabelText('Notes'), ' Updated.');
    await user.click(saveButton());

    await screen.findByRole('heading', { name: 'Item details stub' });
    expect(openStored(mine, getMockItems()[0]).totpSecret).toBe('JBSWY3DPEHPK3PXP');
  });

  it('does not open an item the user can only view', async () => {
    const family = makeTestVault({ id: FAMILY_VAULT_ID, name: 'Family', permission: 'View' });
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [family.vault] });
    const record = serverItem(encryptNewItem(family.vault, netflix).request);
    setMockItems([record]);
    renderEditor(`/items/${record.id}/edit`);

    expect(await screen.findByRole('heading', { name: "You can't edit this item" })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Save item' })).not.toBeInTheDocument();
  });

  it('says so when the item does not exist', async () => {
    serve([netflix]);
    renderEditor('/items/00000000-0000-4000-8000-000000000000/edit');

    expect(await screen.findByRole('heading', { name: "We can't find this item" })).toBeVisible();
  });
});

describe('EditItem: conflicts', () => {
  const saveElsewhere = ({ vault }: TestVault, record: ItemResponse, payload: ItemPayloadInput) => {
    const edit = encryptItemEdit(vault, record, payload);
    const theirs: ItemResponse = {
      ...record,
      encryptedPayload: edit.encryptedPayload,
      revision: edit.revision,
      rowVersion: btoa('00000042'),
      updatedAt: '2026-12-15T10:00:00Z',
    };
    setMockItems([theirs]);
    return theirs;
  };

  const startConflict = async () => {
    const setup = serve([netflix]);
    const view = renderEditor(`/items/${setup.records[0].id}/edit`);
    await screen.findByLabelText(/^Title/);
    await view.user.clear(title());
    await view.user.type(title(), 'Netflix (mine)');
    saveElsewhere(setup.mine, setup.records[0], {
      ...netflix,
      title: 'Netflix (theirs)',
      password: 'their-password',
      notes: 'Their notes',
    });
    await view.user.click(saveButton());
    const dialog = await screen.findByRole('dialog', { name: 'Someone else changed this item' });
    return { ...setup, ...view, dialog };
  };

  it('shows both versions of the fields that differ, with secrets masked, and nothing else', async () => {
    const { dialog, user } = await startConflict();

    const groups = within(dialog)
      .getAllByRole('radiogroup')
      .map((group) => group.getAttribute('aria-label'));
    expect(groups).toEqual(['Title', 'Password', 'Notes']);
    const titleGroup = within(dialog).getByRole('radiogroup', { name: 'Title' });
    expect(within(titleGroup).getByText('Netflix (mine)')).toBeVisible();
    expect(within(titleGroup).getByText('Netflix (theirs)')).toBeVisible();
    expect(dialog.textContent).not.toContain('their-password');
    expect(dialog.textContent).not.toContain('old-password');

    await user.click(within(dialog).getByRole('switch', { name: 'Show secret values' }));
    expect(dialog.textContent).toContain('their-password');
    expect(dialog.textContent).toContain('old-password');
  });

  it('merges per field and saves on top of the server version, losing nothing', async () => {
    const { dialog, user, mine } = await startConflict();

    await user.click(
      within(within(dialog).getByRole('radiogroup', { name: 'Notes' })).getByRole('radio', {
        name: /Their version/,
      }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Save my choices' }));

    expect(await screen.findByRole('heading', { name: 'Item details stub' })).toBeVisible();
    const [stored] = getMockItems();
    expect(stored.revision).toBe(3);
    expect(openStored(mine, stored)).toMatchObject({
      title: 'Netflix (mine)',
      password: 'old-password',
      notes: 'Their notes',
    });
  });

  it('can take the whole server version', async () => {
    const { dialog, user, mine } = await startConflict();

    await user.click(within(dialog).getByRole('button', { name: 'Use all of theirs' }));

    await screen.findByRole('heading', { name: 'Item details stub' });
    expect(openStored(mine, getMockItems()[0])).toMatchObject({
      title: 'Netflix (theirs)',
      password: 'their-password',
      notes: 'Their notes',
    });
  });

  it('can keep the whole edit', async () => {
    const { dialog, user, mine } = await startConflict();

    await user.click(within(dialog).getByRole('button', { name: 'Keep all of mine' }));

    await screen.findByRole('heading', { name: 'Item details stub' });
    expect(openStored(mine, getMockItems()[0])).toMatchObject({
      title: 'Netflix (mine)',
      password: 'old-password',
      notes: 'Family plan',
    });
  });

  it('does not overwrite anything until a choice is made: saving again opens the dialog again', async () => {
    const { dialog, user } = await startConflict();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(title()).toHaveValue('Netflix (mine)');
    expect(getMockItems()[0].revision).toBe(2);

    await user.click(saveButton());

    expect(
      await screen.findByRole('dialog', { name: 'Someone else changed this item' }),
    ).toBeVisible();
    expect(getMockItems()[0].revision).toBe(2);
  });

  it('saves again by itself when the other change touched nothing the form shows', async () => {
    const { mine, records } = serve([netflix]);
    const { user } = renderEditor(`/items/${records[0].id}/edit`);
    await user.type(await screen.findByLabelText('Notes'), ' Mine.');
    saveElsewhere(mine, records[0], { ...netflix, notes: 'Family plan Mine.' });

    await user.click(saveButton());

    expect(await screen.findByRole('heading', { name: 'Item details stub' })).toBeVisible();
    expect(getMockItems()[0].revision).toBe(3);
  });
});

describe('EditItem: favorite', () => {
  const favoriteSwitch = () => screen.getByRole('switch', { name: 'Add to favorites' });

  it('adds a new item to my favorites when asked to', async () => {
    serve([], { extraVaults: false });
    const { user } = renderEditor('/items/new');

    await user.type(await screen.findByLabelText(/^Title/), 'Spotify');
    expect(screen.getByText('Only you see your favorites, even in shared vaults.')).toBeVisible();
    expect(favoriteSwitch()).not.toBeChecked();
    await user.click(favoriteSwitch());
    await user.click(saveButton());

    expect(await screen.findByRole('heading', { name: 'Item details stub' })).toBeVisible();
    expect(getMockItems()).toHaveLength(1);
    expect(getMockItems()[0].isFavorite).toBe(true);
  });

  it('leaves a new item out of the favorites by default', async () => {
    serve([], { extraVaults: false });
    const { user } = renderEditor('/items/new');

    await user.type(await screen.findByLabelText(/^Title/), 'Spotify');
    await user.click(saveButton());

    expect(await screen.findByRole('heading', { name: 'Item details stub' })).toBeVisible();
    expect(getMockItems()[0].isFavorite).toBe(false);
  });

  it('shows and removes the favorite of an existing item', async () => {
    const { records } = serve([netflix], { extraVaults: false });
    setMockItems([{ ...records[0], isFavorite: true }]);
    const { user } = renderEditor(`/items/${records[0].id}/edit`);

    await waitFor(() => expect(favoriteSwitch()).toBeChecked());
    await user.click(favoriteSwitch());
    await user.click(saveButton());

    expect(await screen.findByRole('heading', { name: 'Item details stub' })).toBeVisible();
    expect(getMockItems()[0].isFavorite).toBe(false);
    expect(getMockItems()[0].revision).toBe(2);
  });

  it('saves the item and says so on the next screen when the favorite cannot be saved', async () => {
    server.use(
      http.put(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id/favorite`, () =>
        HttpResponse.json(null, { status: 500 }),
      ),
    );
    serve([], { extraVaults: false });
    const { user } = renderWithProviders(
      <Routes>
        <Route element={<VaultDataLayout />}>
          <Route path="/items/new" element={<EditItem />} />
          <Route path="/items" element={<Items />}>
            <Route path=":itemId" />
          </Route>
        </Route>
      </Routes>,
      { route: '/items/new', preloadedState: { auth: { status: 'signedIn' } } },
    );

    await user.type(await screen.findByLabelText(/^Title/), 'Spotify');
    await user.click(screen.getByRole('switch', { name: 'Add to favorites' }));
    await user.click(saveButton());

    expect(
      await screen.findByText(
        "The item was saved, but your favorite couldn't be changed. Use the star to try again.",
      ),
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'Spotify' })).toBeInTheDocument();
    expect(getMockItems()).toHaveLength(1);
    expect(getMockItems()[0].isFavorite).toBe(false);
    expect(screen.getByRole('button', { name: 'Add to favorites' })).toBeInTheDocument();
  });
});

describe('EditItem: unsaved changes', () => {
  it('leaves at once when nothing was changed', async () => {
    serve();
    const { user } = renderEditor('/items/new');

    await user.click(await screen.findByRole('link', { name: 'Cancel' }));

    expect(await screen.findByRole('heading', { name: 'Items stub' })).toBeVisible();
  });

  it('asks before leaving with changes, and stays when asked to', async () => {
    serve();
    const { user } = renderEditor('/items/new');
    await user.type(await screen.findByLabelText(/^Title/), 'Draft');

    await user.click(screen.getByRole('link', { name: 'Cancel' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/You have unsaved changes/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(title()).toHaveValue('Draft');
    expect(screen.queryByRole('heading', { name: 'Items stub' })).not.toBeInTheDocument();
  });

  it('drops the draft when the user chooses to discard it', async () => {
    serve();
    const { user } = renderEditor('/items/new');
    await user.type(await screen.findByLabelText(/^Title/), 'Draft');

    await user.click(screen.getByRole('link', { name: 'Back' }));
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }));

    expect(await screen.findByRole('heading', { name: 'Items stub' })).toBeVisible();
    expect(getMockItems()).toHaveLength(0);
  });

  it('does not ask after a successful save', async () => {
    serve();
    const { user } = renderEditor('/items/new');
    await user.type(await screen.findByLabelText(/^Title/), 'Router');
    await user.click(saveButton());

    expect(await screen.findByRole('heading', { name: 'Item details stub' })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('warns the browser before the page is closed while there are changes', async () => {
    serve();
    const { user } = renderEditor('/items/new');
    const closing = () => {
      const event = new Event('beforeunload', { cancelable: true });
      act(() => {
        window.dispatchEvent(event);
      });
      return event.defaultPrevented;
    };
    await screen.findByLabelText(/^Title/);
    expect(closing()).toBe(false);

    await user.type(title(), 'Draft');

    expect(closing()).toBe(true);
  });
});
