import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import { cancelClipboardClear } from '~/hooks/useClipboard';
import type { VaultSummary } from '~/hooks/useVaultSummaries';
import { renderWithProviders } from '~/test';
import { TEST_USER_ID, unlockTestKeyRing } from '~/test/crypto';
import { testVaultSummary } from '~/test/items';

import { type DetailItem } from '../common';
import { ItemDetails } from '../component';

beforeEach(async () => {
  await unlockTestKeyRing();
});

afterEach(() => {
  cancelClipboardClear();
  keyRing.lock();
  vi.restoreAllMocks();
});

const ITEM: DetailItem = {
  id: 'f0e1d2c3-b4a5-4697-8879-6a5b4c3d2e1f',
  vaultId: 'vault',
  revision: 2,
  updatedAt: '2026-12-02T10:00:00Z',
  updatedByUserId: TEST_USER_ID,
  payload: {
    type: 'login',
    title: 'ING Bank',
    username: 'cosmin.vana',
    password: 'Kq7!mzR2#vLp9x',
    urls: ['homebank.ing.ro', 'javascript:alert(1)'],
    notes: 'Hardware token is in the desk drawer.',
    customFields: [
      { name: 'Customer ID', value: '4419 2210', hidden: false },
      { name: 'Card PIN', value: '4826', hidden: true },
    ],
  },
};

const PERSONAL: VaultSummary = testVaultSummary({
  id: 'vault',
  name: 'My vault',
  hue: 'deep',
  type: 'Personal',
  permission: 'Manage',
  rotationPending: false,
});

const setup = (props: Partial<Parameters<typeof ItemDetails>[0]> = {}) =>
  renderWithProviders(
    <ItemDetails item={ITEM} vault={PERSONAL} currentUserId={TEST_USER_ID} {...props} />,
    { preloadedState: { auth: { status: 'signedIn' } } },
  );

describe('ItemDetails', () => {
  it('shows the fields, with secrets masked by default', () => {
    setup();

    expect(screen.getByText('cosmin.vana')).toBeInTheDocument();
    expect(screen.getByText('Customer ID')).toBeInTheDocument();
    expect(screen.getByText('4419 2210')).toBeInTheDocument();
    expect(screen.getByText('Hardware token is in the desk drawer.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Password hidden' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Card PIN hidden' })).toBeInTheDocument();
    expect(screen.queryByText('4826')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Kq7');
    expect(screen.getByText('Personal. Only you can see items here.')).toBeInTheDocument();
    expect(screen.getByText(/^Edited .* by you$/)).toBeInTheDocument();
  });

  it('reveals a secret and masks it again when the window loses focus', async () => {
    const { user } = setup();

    await user.click(screen.getByRole('button', { name: 'Show Password' }));
    expect(document.body.textContent).toContain('Kq7!mzR2#vLp9x');
    expect(screen.getByRole('img', { name: 'Card PIN hidden' })).toBeInTheDocument();

    fireEvent.blur(window);

    await waitFor(() => expect(screen.getByRole('img', { name: 'Password hidden' })).toBeVisible());
    expect(document.body.textContent).not.toContain('Kq7');
  });

  it('copies a value and says when the clipboard is cleared', async () => {
    const { user } = setup();

    await user.click(screen.getByRole('button', { name: 'Copy Password' }));

    expect(await navigator.clipboard.readText()).toBe('Kq7!mzR2#vLp9x');
    expect(await screen.findByText(/^Copied\. Clears in 30 s/)).toBeInTheDocument();
  });

  it('copies a hidden custom field without revealing it', async () => {
    const { user } = setup();

    await user.click(screen.getByRole('button', { name: 'Copy Card PIN' }));

    expect(await navigator.clipboard.readText()).toBe('4826');
    expect(screen.queryByText('4826')).not.toBeInTheDocument();
  });

  it('opens web addresses in a new tab without opener access and never links other schemes', () => {
    setup();

    const link = screen.getByRole('link', { name: 'homebank.ing.ro' });
    expect(link).toHaveAttribute('href', 'https://homebank.ing.ro/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText('javascript:alert(1)')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'javascript:alert(1)' })).not.toBeInTheDocument();
    expect(document.querySelector('a[href^="javascript"]')).toBeNull();
  });

  it('says another member edited it in a shared vault and links to its members', () => {
    setup({
      item: { ...ITEM, updatedByUserId: 'someone-else' },
      vault: { ...PERSONAL, name: 'Streaming', type: 'Shared' },
    });

    expect(screen.getByText(/^Edited .* by another member$/)).toBeInTheDocument();
    expect(screen.getByText('Streaming')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See members' })).toHaveAttribute(
      'href',
      '/vaults/vault',
    );
  });

  it('names the member who edited it, and keeps the generic wording for a former member', () => {
    const names: Record<string, string> = { 'ana-id': 'Ana Vana' };
    const memberName = (userId: string) => names[userId];
    const shared = { ...PERSONAL, name: 'Streaming', type: 'Shared' as const };

    const { unmount } = setup({
      item: { ...ITEM, updatedByUserId: 'ana-id' },
      vault: shared,
      memberName,
    });
    expect(screen.getByText(/^Edited .* by Ana Vana$/)).toBeInTheDocument();
    unmount();

    setup({ item: { ...ITEM, updatedByUserId: 'former-id' }, vault: shared, memberName });
    expect(screen.getByText(/^Edited .* by another member$/)).toBeInTheDocument();
  });

  it('shows only the fields of an old version in the history', () => {
    setup({ fieldsOnly: true });

    expect(screen.getByText('cosmin.vana')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Password hidden' })).toBeInTheDocument();
    expect(screen.queryByText('Who can see it')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Edited /)).not.toBeInTheDocument();
  });

  it('offers Edit, Share, Copy and Move to trash unless the member may only view', async () => {
    const onMoveToTrash = vi.fn();
    const { user, unmount } = setup({ withHeader: true, onMoveToTrash });
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveAttribute(
      'href',
      `/items/${ITEM.id}/edit`,
    );
    expect(screen.getByRole('menuitem', { name: 'History' })).toHaveAttribute(
      'href',
      `/items/${ITEM.id}/history`,
    );
    expect(screen.getByRole('menuitem', { name: 'Copy to another vault' })).toHaveAttribute(
      'href',
      `/items/${ITEM.id}/share?copy=1`,
    );
    expect(screen.queryByRole('menuitem', { name: /favorites/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Move to trash' }));
    expect(onMoveToTrash).toHaveBeenCalledOnce();
    unmount();

    const view = setup({
      withHeader: true,
      vault: { ...PERSONAL, permission: 'View' },
      onMoveToTrash,
    });
    await view.user.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.queryByRole('menuitem', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Move to trash/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /^Share/ })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'History' })).toBeInTheDocument();
  });

  it('offers the star and the menu entry to every member, also with View only', async () => {
    const onFavoriteChange = vi.fn();
    const { user, unmount } = setup({
      withHeader: true,
      vault: { ...PERSONAL, permission: 'View' },
      onFavoriteChange,
    });

    await user.click(screen.getByRole('button', { name: 'Add to favorites' }));
    expect(onFavoriteChange).toHaveBeenLastCalledWith(true);
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Add to favorites' }));
    expect(onFavoriteChange).toHaveBeenCalledTimes(2);
    unmount();

    const favorite = setup({ withHeader: true, isFavorite: true, onFavoriteChange });
    await favorite.user.click(screen.getByRole('button', { name: 'Remove from favorites' }));
    expect(onFavoriteChange).toHaveBeenLastCalledWith(false);
    await favorite.user.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('menuitem', { name: 'Remove from favorites' })).toBeInTheDocument();
  });
});
