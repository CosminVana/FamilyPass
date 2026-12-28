import { screen, within } from '@testing-library/react';
import { Navigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { encryptNewItem } from '~/features/VaultData';
import { type AccountKeysResponse } from '~/store';
import { renderWithProviders } from '~/test';
import { TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { setMockServerAccount } from '~/test/handlers/account';
import { setMockItems } from '~/test/handlers/items';
import { makeTestVault, serverItem } from '~/test/items';
import { HUES } from '~/theme';

import { Vaults } from '../component';

const STREAMING_ID = '99887766-5544-4332-8110-ffeeddccbbaa';
const CAR_ID = '88776655-4433-4221-8000-eeddccbbaa99';
const FAMILY_ID = '77665544-3322-4110-8fff-ddccbbaa9988';
const FORGED_ID = '66554433-2211-4000-8eee-ccbbaa998877';

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const renderVaults = () =>
  renderWithProviders(<Vaults />, {
    route: '/vaults',
    preloadedState: { auth: { status: 'signedIn' } },
  });

const section = (name: string) => screen.getByRole('region', { name });
const rowOf = (vaultId: string) =>
  screen.getAllByRole('listitem').find((row) => row.getAttribute('data-vault') === vaultId)!;

describe('Vaults', () => {
  it('groups the vaults with their colour, icon, counts and permission', async () => {
    const mine = makeTestVault({ name: 'My vault', type: 'Personal' });
    const streaming = makeTestVault({
      id: STREAMING_ID,
      name: 'Streaming',
      colour: HUES.teal,
      icon: 'tv',
      memberCount: 4,
    });
    const car = makeTestVault({
      id: CAR_ID,
      name: 'Car and insurance',
      permission: 'Edit',
      memberCount: 2,
    });
    car.vault.rotationPending = true;
    const family = makeTestVault({ id: FAMILY_ID, name: 'Kids', type: 'Family', memberCount: 3 });
    family.vault.ownerFamilyId = family.vault.ownerUserId;
    family.vault.ownerUserId = null;
    streaming.vault.rotationPending = true;
    setMockServerAccount({
      keys: {} as AccountKeysResponse,
      vaults: [streaming.vault, mine.vault, car.vault, family.vault],
    });
    setMockItems([
      serverItem(encryptNewItem(streaming.vault, { type: 'note', title: 'Netflix' }).request),
      serverItem(encryptNewItem(mine.vault, { type: 'note', title: 'Bank' }).request),
    ]);

    renderVaults();

    await screen.findByText('Streaming');
    expect(within(section('Personal')).getByText('My vault')).toBeInTheDocument();
    expect(await screen.findByText("Only you. 1 item. Can't be shared.")).toBeInTheDocument();
    const shared = within(section('Shared vaults'));
    expect(shared.getAllByRole('listitem').map((row) => row.getAttribute('data-vault'))).toEqual([
      CAR_ID,
      STREAMING_ID,
    ]);
    expect(within(section('Family vaults')).getByText('Kids')).toBeInTheDocument();

    const streamingRow = rowOf(STREAMING_ID);
    expect(streamingRow).toHaveTextContent('4 people. 1 item.');
    expect(within(streamingRow).getByText('Manage')).toBeInTheDocument();
    expect(within(streamingRow).getByText('Removal not finished')).toBeInTheDocument();
    expect(within(rowOf(CAR_ID)).queryByText('Removal not finished')).not.toBeInTheDocument();
    expect(within(rowOf(CAR_ID)).getByText('Can edit')).toBeInTheDocument();
    expect(streamingRow.querySelector('[data-hue="teal"][data-icon="tv"]')).not.toBeNull();

    expect(within(rowOf(TEST_VAULT_ID)).getByRole('link')).toHaveAttribute(
      'href',
      `/items?vault=${TEST_VAULT_ID}`,
    );
    expect(within(streamingRow).getByRole('link')).toHaveAttribute(
      'href',
      `/vaults/${STREAMING_ID}`,
    );
    expect(screen.getAllByRole('link', { name: /New shared vault/ })[0]).toHaveAttribute(
      'href',
      '/vaults/new',
    );
  });

  it('lists a vault that failed its checks as one that cannot be opened', async () => {
    const mine = makeTestVault({ name: 'My vault', type: 'Personal' });
    const forged = makeTestVault({ id: FORGED_ID, name: 'Looks personal', type: 'Personal' });
    setMockServerAccount({
      keys: {} as AccountKeysResponse,
      vaults: [mine.vault, { ...forged.vault, type: 'Shared' }],
    });

    renderVaults();

    const row = await screen.findByText("Can't be opened: its details don't match.");
    const listItem = row.closest('li')!;
    expect(listItem).toHaveTextContent("Vault that can't be opened");
    expect(listItem).not.toHaveTextContent('Looks personal');
    expect(within(listItem).getByRole('link')).toHaveAttribute('href', `/vaults/${FORGED_ID}`);
  });

  it('confirms what the previous screen did (a deleted vault)', async () => {
    setMockServerAccount({
      keys: {} as AccountKeysResponse,
      vaults: [makeTestVault({ name: 'My vault', type: 'Personal' }).vault],
    });

    renderWithProviders(<Vaults />, {
      route: '/deleted',
      routes: [
        { path: '/deleted', element: <Navigate to="/vaults" state={{ notice: 'vaultDeleted' }} /> },
      ],
      preloadedState: { auth: { status: 'signedIn' } },
    });

    expect(await screen.findByText('Vault deleted.')).toBeInTheDocument();
  });

  it('invites to create the first shared vault', async () => {
    setMockServerAccount({
      keys: {} as AccountKeysResponse,
      vaults: [makeTestVault({ name: 'My vault', type: 'Personal' }).vault],
    });

    renderVaults();

    expect(await screen.findByText('No shared vaults yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create one' })).toHaveAttribute('href', '/vaults/new');
  });
});
