import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Folder } from '~/hooks/useFolders';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import { renderWithProviders } from '~/test';
import { testVaultSummary } from '~/test/items';

import { ItemList } from '../component';
import type { ListedItem } from '../search';

const VAULT_ID = 'vault';

const vault: VaultSummary = testVaultSummary({
  id: VAULT_ID,
  name: 'My vault',
  hue: 'deep',
  type: 'Personal',
  permission: 'Edit',
  rotationPending: false,
});

const folder = (id: string, name: string, parentFolderId: string | null = null): Folder => ({
  id,
  vaultId: VAULT_ID,
  parentFolderId,
  name,
  source: {
    id,
    vaultId: VAULT_ID,
    parentFolderId,
    encryptedName: '',
    keyVersion: 1,
    rowVersion: '',
  },
});

const folders = [
  folder('bank', 'Banking'),
  folder('cards', 'Cards', 'bank'),
  folder('work', 'Work'),
];

const item = (
  id: string,
  title: string,
  folderId: string | null,
  isFavorite = false,
): ListedItem => ({
  id,
  vaultId: VAULT_ID,
  folderId,
  isFavorite,
  payload: { type: 'login', title, username: '', password: '', urls: [], notes: '' },
});

const items = [
  item('1', 'Bank login', 'bank'),
  item('2', 'Visa', 'cards'),
  item('3', 'Jira', 'work'),
  item('4', 'Netflix', null),
];

const setup = (props: Partial<Parameters<typeof ItemList>[0]> = {}) => {
  const onFolderFilterChange = vi.fn();
  const view = renderWithProviders(
    <ItemList
      items={items}
      damaged={[]}
      vaults={[vault]}
      onVaultFilterChange={vi.fn()}
      folders={folders}
      onFolderFilterChange={onFolderFilterChange}
      query=""
      onQueryChange={vi.fn()}
      isLoading={false}
      itemTo={(id) => `/items/${id}`}
      newItemTo="/items/new"
      {...props}
    />,
  );
  return { ...view, onFolderFilterChange };
};

const titles = () =>
  within(screen.getByRole('list', { name: /items/i }))
    .queryAllByRole('link')
    .map((link) => link.textContent);

describe('ItemList folders', () => {
  it('shows the items of a folder and of its sub-folders', () => {
    setup({ folderFilter: 'bank' });

    const shown = titles();
    expect(shown).toHaveLength(2);
    expect(shown.join(' ')).toContain('Bank login');
    expect(shown.join(' ')).toContain('Visa');
  });

  it('lists every item without a folder filter, and says when a folder is empty', () => {
    const { unmount } = setup();
    expect(titles()).toHaveLength(4);
    unmount();

    setup({ folderFilter: 'work', items: items.filter((i) => i.folderId !== 'work') });
    expect(screen.getByText('No items in this folder.')).toBeInTheDocument();
  });

  it('offers the folder tree as a filter menu on small screens', async () => {
    const { user, onFolderFilterChange } = setup({ folderFilterMenu: true, folderFilter: 'cards' });

    await user.click(screen.getByRole('button', { name: 'Folder: Banking / Cards' }));
    const menu = await screen.findByRole('menu', { name: 'Filter by folder' });
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((entry) => entry.textContent),
    ).toEqual(['All folders', 'Banking', 'Cards', 'Work']);

    await user.click(within(menu).getByRole('menuitem', { name: 'Work' }));
    expect(onFolderFilterChange).toHaveBeenCalledWith('work');
  });

  it('shows the chosen folder as a button that clears the filter when the drawer holds the tree', async () => {
    const { user, onFolderFilterChange } = setup({ folderFilter: 'cards' });

    expect(screen.queryByRole('button', { name: /^Folder:/ })).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Show all folders (now: Banking / Cards)' }),
    );
    expect(onFolderFilterChange).toHaveBeenCalledWith(undefined);
  });
});

describe('ItemList favorites', () => {
  const withFavorites = [
    item('1', 'Bank login', 'bank', true),
    item('2', 'Visa', 'cards'),
    item('3', 'Jira', 'work', true),
    item('4', 'Netflix', null),
  ];

  it('lists the favorites first under their own heading, then every item', () => {
    setup({ items: withFavorites });

    const list = screen.getByRole('list', { name: /items/i });
    expect(within(list).getByText('Favorites')).toBeInTheDocument();
    expect(within(list).getByText('All items')).toBeInTheDocument();
    const shown = titles();
    expect(shown).toHaveLength(6);
    expect(shown.slice(0, 2).join(' ')).toMatch(/Bank login.*Jira|Jira.*Bank login/);
  });

  it('has no favorites heading when there are no favorites, or while searching', () => {
    const { unmount } = setup();
    expect(screen.queryByText('All items')).not.toBeInTheDocument();
    expect(titles()).toHaveLength(4);
    unmount();

    setup({ items: withFavorites, query: 'Jira' });
    expect(screen.queryByText('All items')).not.toBeInTheDocument();
  });

  it('shows only the favorites with the favorites filter, and says when there are none', () => {
    const { unmount } = setup({ items: withFavorites, favoritesOnly: true });
    const shown = titles();
    expect(shown).toHaveLength(2);
    expect(shown.join(' ')).not.toContain('Visa');
    expect(screen.queryByText('All items')).not.toBeInTheDocument();
    unmount();

    setup({ favoritesOnly: true });
    expect(screen.getByText('No favorites yet')).toBeInTheDocument();
  });

  it('offers a Favorites chip that turns the filter on and off', async () => {
    const onFavoritesOnlyChange = vi.fn();
    const { user, unmount } = setup({ favoritesChip: true, onFavoritesOnlyChange });

    const chip = screen.getByRole('button', { name: 'Favorites' });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    await user.click(chip);
    expect(onFavoritesOnlyChange).toHaveBeenCalledWith(true);
    unmount();

    setup({ favoritesChip: true, favoritesOnly: true, onFavoritesOnlyChange });
    const pressed = screen.getByRole('button', { name: 'Favorites' });
    expect(pressed).toHaveAttribute('aria-pressed', 'true');
    await user.click(pressed);
    expect(onFavoritesOnlyChange).toHaveBeenCalledWith(false);
  });

  it('puts a star on each row that adds or removes the item', async () => {
    const onFavoriteChange = vi.fn();
    const { user } = setup({ items: withFavorites, onFavoriteChange });

    await user.click(screen.getByRole('button', { name: 'Add Visa to favorites' }));
    expect(onFavoriteChange).toHaveBeenCalledWith(withFavorites[1], true);

    const remove = screen.getAllByRole('button', { name: 'Remove Jira from favorites' });
    expect(remove).toHaveLength(2);
    await user.click(remove[0]);
    expect(onFavoriteChange).toHaveBeenCalledWith(withFavorites[2], false);
  });

  it('has no stars on the rows without a handler', () => {
    setup({ items: withFavorites });
    expect(screen.queryByRole('button', { name: /favorites$/ })).not.toBeInTheDocument();
  });
});
