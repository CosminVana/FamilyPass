import { screen, waitFor } from '@testing-library/react';
import { useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { summarizeVault } from '~/hooks/useVaultSummaries';
import { type AccountKeysResponse } from '~/store';
import { renderWithProviders } from '~/test';
import { unlockTestKeyRing } from '~/test/crypto';
import { getMockServerAccount, setMockServerAccount } from '~/test/handlers/account';
import { getMockCreatedVaults } from '~/test/handlers/vaults';
import { makeTestVault } from '~/test/items';

import { NewVault } from '../component';

beforeEach(async () => {
  await unlockTestKeyRing();
  setMockServerAccount({
    keys: { userId: keyRing.userId } as AccountKeysResponse,
    vaults: [makeTestVault({ name: 'My vault', type: 'Personal' }).vault],
  });
});
afterEach(() => keyRing.lock());

const VaultPage = () => <h1>Vault {useParams().vaultId}</h1>;

describe('NewVault', () => {
  it('creates the vault on this device and opens its page', async () => {
    const { user } = renderWithProviders(<NewVault />, {
      route: '/vaults/new',
      routes: [
        { path: '/vaults/new', element: <NewVault /> },
        { path: '/vaults/:vaultId', element: <VaultPage /> },
      ],
      preloadedState: { auth: { status: 'signedIn' } },
    });

    await user.type(screen.getByLabelText(/Vault name/), 'Streaming');
    await user.click(screen.getByRole('radio', { name: 'Purple' }));
    await user.click(screen.getByRole('button', { name: 'Create vault' }));

    const [created] = await waitFor(() => {
      expect(getMockCreatedVaults()).toHaveLength(1);
      return getMockCreatedVaults();
    });
    expect(await screen.findByRole('heading', { name: `Vault ${created.id}` })).toBeInTheDocument();
    expect(JSON.stringify(created)).not.toContain('Streaming');
    const saved = getMockServerAccount()!.vaults.find((vault) => vault.id === created.id)!;
    expect(summarizeVault(saved)).toMatchObject({
      name: 'Streaming',
      hue: 'plum',
      permission: 'Manage',
    });
  });

  it('has a way back to the vaults', () => {
    renderWithProviders(<NewVault />, {
      route: '/vaults/new',
      preloadedState: { auth: { status: 'signedIn' } },
    });

    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/vaults');
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/vaults');
  });
});
