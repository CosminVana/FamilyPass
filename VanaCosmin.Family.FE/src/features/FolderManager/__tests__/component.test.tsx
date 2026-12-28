import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import { decryptFolder, type Folder, type FolderActionResult } from '~/hooks/useFolders';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import type { AccountKeysResponse } from '~/store';
import { renderWithProviders } from '~/test';
import { TEST_FOLDER_ID, TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { serverFolder } from '~/test/folders';
import { setMockServerAccount } from '~/test/handlers/account';
import { getMockFolders, setMockFolders } from '~/test/handlers/folders';
import { makeTestVault, testVaultSummary } from '~/test/items';

import { FolderMenu } from '../component';
import { FolderDialog } from '../FolderDialog';

const CHILD_ID = 'fedcba98-7654-4321-8fed-cba987654321';
const GRANDCHILD_ID = 'abababab-0000-4000-8000-000000000001';
const SIBLING_ID = 'abababab-0000-4000-8000-000000000002';
const SHARED_HINT =
  'Everyone in this vault sees every folder. Use a separate vault for a different audience.';

const summary = (
  permission: VaultSummary['permission'] = 'Edit',
  type: VaultSummary['type'] = 'Shared',
): VaultSummary =>
  testVaultSummary({
    id: TEST_VAULT_ID,
    name: 'Family',
    hue: 'deep',
    type,
    permission,
    rotationPending: false,
  });

const folder = (id: string, name: string, parentFolderId: string | null = null): Folder => ({
  id,
  vaultId: TEST_VAULT_ID,
  parentFolderId,
  name,
  source: {
    id,
    vaultId: TEST_VAULT_ID,
    parentFolderId,
    encryptedName: '',
    keyVersion: 1,
    rowVersion: '',
  },
});

const tree = [
  folder(TEST_FOLDER_ID, 'Banking'),
  folder(CHILD_ID, 'Cards', TEST_FOLDER_ID),
  folder(GRANDCHILD_ID, 'Old cards', CHILD_ID),
  folder(SIBLING_ID, 'Work'),
];

describe('FolderDialog', () => {
  const setup = (
    props: Partial<Parameters<typeof FolderDialog>[0]> = {},
    result: FolderActionResult = 'done',
  ) => {
    const onSubmit = vi.fn().mockResolvedValue(result);
    const onClose = vi.fn();
    const view = renderWithProviders(
      <FolderDialog
        mode="create"
        vault={summary()}
        folders={tree}
        onClose={onClose}
        onSubmit={onSubmit}
        {...props}
      />,
    );
    return { ...view, onSubmit, onClose };
  };

  it('creates a folder in the chosen parent and shows the shared-vault hint', async () => {
    const { user, onSubmit, onClose } = setup({ initialParentId: TEST_FOLDER_ID });

    expect(screen.getByText(SHARED_HINT)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Inside' })).toHaveTextContent('Banking');

    await user.type(screen.getByRole('textbox', { name: 'Name' }), '  Taxes ');
    await user.click(screen.getByRole('button', { name: 'Create folder' }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ name: 'Taxes', parentFolderId: TEST_FOLDER_ID }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('gives no shared-vault hint in a personal vault', () => {
    setup({ vault: summary('Edit', 'Personal') });

    expect(screen.queryByText(SHARED_HINT)).not.toBeInTheDocument();
    expect(
      screen.getByText("Folders keep a vault tidy. They don't change who can see an item."),
    ).toBeInTheDocument();
  });

  it('needs a name of at most 100 characters', async () => {
    const { user, onSubmit } = setup();

    await user.type(screen.getByRole('textbox', { name: 'Name' }), '   ');
    await user.click(screen.getByRole('button', { name: 'Create folder' }));
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument();

    await user.clear(screen.getByRole('textbox', { name: 'Name' }));
    await user.click(screen.getByRole('textbox', { name: 'Name' }));
    await user.paste('x'.repeat(101));
    await user.click(screen.getByRole('button', { name: 'Create folder' }));
    expect(await screen.findByText('Use at most 100 characters.')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('never offers the folder itself or its sub-folders as the new parent', async () => {
    const { user, onSubmit } = setup({ mode: 'edit', folder: tree[1] });

    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Cards');
    expect(screen.queryByText(SHARED_HINT)).not.toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: 'Inside' }));
    const options = within(await screen.findByRole('listbox')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'Top level of the vault',
      'Banking',
      'Work',
    ]);

    await user.click(screen.getByRole('option', { name: 'Work' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ name: 'Cards', parentFolderId: SIBLING_ID }),
    );
  });

  it.each<[FolderActionResult, string]>([
    ['conflict', 'Someone else changed the folders of this vault. Try again.'],
    ['forbidden', "You can't change the folders of this vault anymore."],
    ['locked', 'Unlock the vault to change folders.'],
    ['failed', "The folder couldn't be saved. Try again."],
  ])('stays open and explains a %s result', async (result, text) => {
    const { user, onClose } = setup({ mode: 'edit', folder: tree[3] }, result);

    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('FolderMenu', () => {
  beforeEach(() => unlockTestKeyRing());
  afterEach(() => keyRing.lock());

  const setupVault = () => {
    const { vault } = makeTestVault({ type: 'Shared' });
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [vault] });
    return vault;
  };

  const render = (props: Partial<Parameters<typeof FolderMenu>[0]> = {}) =>
    renderWithProviders(<FolderMenu vault={summary()} folders={[]} {...props} />, {
      preloadedState: { auth: { status: 'signedIn' } },
    });

  it('is hidden from a member who can only view the vault', () => {
    render({ vault: summary('View') });

    expect(screen.queryByRole('button', { name: 'Folder actions' })).not.toBeInTheDocument();
  });

  it('creates an encrypted folder in the vault', async () => {
    const vault = setupVault();
    const { user } = render();

    await user.click(screen.getByRole('button', { name: 'Folder actions' }));
    expect(screen.queryByRole('menuitem', { name: 'Delete folder' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'New folder' }));
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), 'Banking');
    await user.click(screen.getByRole('button', { name: 'Create folder' }));

    expect(await screen.findByText('Folder created.')).toBeInTheDocument();
    const [created] = getMockFolders();
    expect(created).toMatchObject({ vaultId: TEST_VAULT_ID, parentFolderId: null });
    expect(created.encryptedName).not.toContain('Banking');
    expect(decryptFolder(vault, created).name).toBe('Banking');
  });

  it('deletes the current folder after confirming, and says where its contents went', async () => {
    const vault = setupVault();
    const banking = serverFolder(vault, TEST_FOLDER_ID, 'Banking');
    const cards = serverFolder(vault, CHILD_ID, 'Cards', TEST_FOLDER_ID);
    setMockFolders([banking, cards]);
    const folders = [decryptFolder(vault, banking), decryptFolder(vault, cards)];
    const onDeleted = vi.fn();
    const { user } = render({ folders, current: folders[1], onDeleted });

    await user.click(screen.getByRole('button', { name: 'Folder actions' }));
    expect(screen.getByRole('menuitem', { name: 'New folder here' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Delete folder' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(
      'Delete the folder “Cards”? Its items and folders move to Banking. No item is deleted.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Delete folder' }));

    expect(
      await screen.findByText('Folder deleted. Its items moved up one level.'),
    ).toBeInTheDocument();
    expect(onDeleted).toHaveBeenCalledWith(TEST_FOLDER_ID);
    expect(getMockFolders().map((f) => f.id)).toEqual([TEST_FOLDER_ID]);
  });

  it('renames and moves the current folder', async () => {
    const vault = setupVault();
    const banking = serverFolder(vault, TEST_FOLDER_ID, 'Banking');
    const cards = serverFolder(vault, CHILD_ID, 'Cards', TEST_FOLDER_ID);
    setMockFolders([banking, cards]);
    const folders = [decryptFolder(vault, banking), decryptFolder(vault, cards)];
    const { user } = render({ folders, current: folders[1] });

    await user.click(screen.getByRole('button', { name: 'Folder actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Rename or move folder' }));
    const name = await screen.findByRole('textbox', { name: 'Name' });
    await user.clear(name);
    await user.type(name, 'Credit cards');
    await user.click(screen.getByRole('combobox', { name: 'Inside' }));
    await user.click(await screen.findByRole('option', { name: 'Top level of the vault' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Folder saved.')).toBeInTheDocument();
    const moved = getMockFolders().find((f) => f.id === CHILD_ID)!;
    expect(moved.parentFolderId).toBeNull();
    expect(decryptFolder(vault, moved).name).toBe('Credit cards');
  });
});
