import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { VaultSummary } from '~/hooks/useVaultSummaries';
import { renderWithProviders } from '~/test';
import { testVaultSummary } from '~/test/items';

import { type TrashedListItem, TrashList } from '../component';

const NOW = Date.parse('2026-12-15T12:00:00Z');

const vault = (permission: VaultSummary['permission'], id = 'vault'): VaultSummary =>
  testVaultSummary({
    id,
    name: 'My vault',
    hue: 'deep',
    type: 'Personal',
    permission,
    rotationPending: false,
  });

const item = (overrides: Partial<TrashedListItem> = {}): TrashedListItem => ({
  id: 'item-1',
  vaultId: 'vault',
  title: 'Gym membership',
  type: 'login',
  deletedAt: '2026-12-13T09:00:00Z',
  purgeAt: '2027-01-12T09:00:00Z',
  ...overrides,
});

const setup = (props: Partial<Parameters<typeof TrashList>[0]> = {}) => {
  const onRestore = vi.fn();
  const onDelete = vi.fn();
  const view = renderWithProviders(
    <TrashList
      items={[item()]}
      vaults={[vault('Edit')]}
      isLoading={false}
      retentionDays={30}
      now={NOW}
      onRestore={onRestore}
      onDelete={onDelete}
      {...props}
    />,
  );
  return { ...view, onRestore, onDelete };
};

describe('TrashList', () => {
  it('hands the chosen item to Restore and Delete now', async () => {
    const { user, onRestore, onDelete } = setup();

    await user.click(screen.getByRole('button', { name: 'Restore Gym membership' }));
    await user.click(screen.getByRole('button', { name: 'More actions for Gym membership' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete now' }));

    expect(onRestore).toHaveBeenCalledWith(item());
    expect(onDelete).toHaveBeenCalledWith(item());
  });

  it('offers no actions to a member who can only view the vault', () => {
    setup({ vaults: [vault('View')] });

    expect(screen.getByText('Gym membership')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Restore/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /More actions/ })).not.toBeInTheDocument();
  });

  it('shows the days left, or only the deletion date when the server gave no purge date', () => {
    setup({ items: [item(), item({ id: 'item-2', title: 'Spotify', purgeAt: null })] });

    expect(screen.getByText(/28 days left\./)).toBeInTheDocument();
    expect(screen.getByText(/^Deleted [^.]+\.$/)).toBeInTheDocument();
  });

  it('disables the actions of the item that is being changed', () => {
    setup({ busyId: 'item-1' });

    expect(screen.getByRole('button', { name: 'Restore Gym membership' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'More actions for Gym membership' })).toBeDisabled();
  });

  it('shows the empty state and the explanation', () => {
    setup({ items: [], retentionDays: 14 });

    expect(screen.getByText('Trash is empty.')).toBeInTheDocument();
    expect(screen.getByText(/deleted for good 14 days after/)).toBeInTheDocument();
  });
});
