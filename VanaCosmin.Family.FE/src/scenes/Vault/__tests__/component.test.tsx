import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';

import { keyRing } from '~/crypto';
import { encryptNewItem, VaultDataLayout } from '~/features/VaultData';
import { summarizeVault } from '~/hooks/useVaultSummaries';
import { type AccountKeysResponse } from '~/store';
import { renderWithProviders } from '~/test';
import { TEST_OTHER_USER_ID, TEST_USER_ID, TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { getMockServerAccount, setMockServerAccount } from '~/test/handlers/account';
import { setMockItems } from '~/test/handlers/items';
import { setMockVaultMembers } from '~/test/handlers/vaults';
import { makeTestVault, serverItem } from '~/test/items';
import { HUES } from '~/theme';

import { Vault } from '../component';

const STREAMING_ID = '99887766-5544-4332-8110-ffeeddccbbaa';
const FORGED_ID = '66554433-2211-4000-8eee-ccbbaa998877';

beforeEach(() => unlockTestKeyRing());
afterEach(async () => {
  keyRing.lock();
  await page.viewport(414, 896);
});

function serve(permission: 'View' | 'Edit' | 'Manage' = 'Manage') {
  const mine = makeTestVault({ name: 'My vault', type: 'Personal' });
  const streaming = makeTestVault({
    id: STREAMING_ID,
    name: 'Streaming',
    colour: HUES.plum,
    icon: 'tv',
    permission,
    memberCount: 2,
  });
  setMockServerAccount({
    keys: { userId: keyRing.userId } as AccountKeysResponse,
    vaults: [mine.vault, streaming.vault],
  });
  setMockItems([
    serverItem(encryptNewItem(streaming.vault, { type: 'note', title: 'Netflix' }).request),
    serverItem(encryptNewItem(streaming.vault, { type: 'note', title: 'Spotify' }).request),
    serverItem(encryptNewItem(mine.vault, { type: 'note', title: 'Bank' }).request),
  ]);
  setMockVaultMembers(STREAMING_ID, [
    {
      userId: TEST_USER_ID,
      email: 'me@example.com',
      displayName: 'Cosmin',
      permission,
      status: 'Active',
      invitedByUserId: TEST_USER_ID,
      expiresAt: null,
    },
  ]);
  return { mine, streaming };
}

const VaultsStub = () => {
  const state = useLocation().state as { notice?: string } | null;
  return <h1>Vaults stub {state?.notice}</h1>;
};

const renderVault = (vaultId = STREAMING_ID) =>
  renderWithProviders(
    <Routes>
      <Route element={<VaultDataLayout />}>
        <Route path="/vaults" element={<VaultsStub />} />
        <Route path="/vaults/:vaultId" element={<Vault />} />
      </Route>
    </Routes>,
    { route: `/vaults/${vaultId}`, preloadedState: { auth: { status: 'signedIn' } } },
  );

const h1 = () => screen.getByRole('heading', { level: 1 });

describe('Vault', () => {
  it('shows the vault, only its items, and the manager actions', async () => {
    serve();

    renderVault();

    await waitFor(() => expect(h1()).toHaveTextContent('Streaming'));
    expect(screen.getByText('Shared vault')).toBeInTheDocument();
    expect(screen.getByText('Owner: you')).toBeInTheDocument();
    expect(await screen.findByText('2 items')).toBeInTheDocument();
    expect(await screen.findByText('Netflix')).toBeInTheDocument();
    expect(screen.getByText('Spotify')).toBeInTheDocument();
    expect(screen.queryByText('Bank')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Vault:/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New item' })).toHaveAttribute(
      'href',
      `/items/new?vault=${STREAMING_ID}`,
    );
    expect(screen.getByRole('link', { name: 'Add person' })).toHaveAttribute(
      'href',
      `/vaults/${STREAMING_ID}/invite`,
    );
    expect(screen.getByRole('button', { name: 'Vault actions' })).toBeInTheDocument();
  });

  it('shows items and people in tabs below lg, side by side from lg', async () => {
    serve();
    const { user } = renderVault();

    await user.click(await screen.findByRole('tab', { name: 'People (2)' }));
    expect(await screen.findByText('Cosmin (you)')).toBeInTheDocument();
    expect(screen.queryByText('Netflix')).not.toBeInTheDocument();

    await page.viewport(1400, 900);
    await waitFor(() => expect(screen.queryByRole('tab')).not.toBeInTheDocument());
    expect(screen.getByRole('region', { name: 'Items' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'People' })).getByText('Cosmin (you)'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Netflix')).toBeInTheDocument();
  });

  it('offers no changes to a viewer', async () => {
    serve('View');

    renderVault();

    await screen.findByText('Netflix');
    expect(screen.getByText('Can view')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'New item' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Add person' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vault actions' })).not.toBeInTheDocument();
  });

  it('renames the vault', async () => {
    serve();
    const { user } = renderVault();

    await user.click(await screen.findByRole('button', { name: 'Vault actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Rename' }));
    const dialog = screen.getByRole('dialog');
    await user.clear(within(dialog).getByLabelText(/Vault name/));
    await user.type(within(dialog).getByLabelText(/Vault name/), 'Films');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(h1()).toHaveTextContent('Films'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const saved = getMockServerAccount()!.vaults.find((vault) => vault.id === STREAMING_ID)!;
    expect(summarizeVault(saved).name).toBe('Films');
  });

  it('deletes the vault after its name is typed and returns to the vaults', async () => {
    serve();
    const { user } = renderVault();

    await screen.findByText('Netflix');
    await user.click(screen.getByRole('button', { name: 'Vault actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete vault' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('This deletes the vault and its 2 items');
    await user.type(within(dialog).getByLabelText('Type “Streaming” to confirm'), 'Streaming');
    await user.click(within(dialog).getByRole('button', { name: 'Delete vault' }));

    await waitFor(() => expect(h1()).toHaveTextContent('Vaults stub vaultDeleted'));
    expect(getMockServerAccount()!.vaults.map((vault) => vault.id)).toEqual([TEST_VAULT_ID]);
  });

  it('shows only the security warning for a vault that failed its checks', async () => {
    const mine = makeTestVault({ name: 'My vault', type: 'Personal' });
    const forged = makeTestVault({ id: FORGED_ID, name: 'Looks fine', type: 'Personal' });
    setMockServerAccount({
      keys: {} as AccountKeysResponse,
      vaults: [mine.vault, { ...forged.vault, type: 'Shared', ownerUserId: TEST_OTHER_USER_ID }],
    });

    renderVault(FORGED_ID);

    expect(await screen.findByText("This vault can't be used")).toBeInTheDocument();
    expect(h1()).toHaveTextContent("Vault that can't be opened");
    expect(screen.queryByText('Looks fine')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });

  it('says so when the vault is not in the list', async () => {
    serve();

    renderVault('12121212-3434-4565-8787-909090909090');

    expect(await screen.findByText('Vault not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All vaults' })).toHaveAttribute('href', '/vaults');
  });
});
