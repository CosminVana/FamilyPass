import { screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { encryptNewItem, type ItemPayloadInput, VaultDataLayout } from '~/features/VaultData';
import { type AccountKeysResponse, type ItemResponse } from '~/store';
import { renderWithProviders } from '~/test';
import { TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { setMockServerAccount } from '~/test/handlers/account';
import { getMockItems, setMockItems } from '~/test/handlers/items';
import { makeTestVault, serverItem } from '~/test/items';

import { Trash } from '../component';

const SHARED_VAULT_ID = '99887766-5544-4332-8110-ffeeddccbbaa';
const DAY_MS = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  await unlockTestKeyRing();
});

afterEach(() => keyRing.lock());

const login = (title: string): ItemPayloadInput => ({
  type: 'login',
  title,
  username: `${title.toLowerCase().replaceAll(' ', '.')}@example.com`,
  password: `pw-${title}`,
});

const day = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(iso));

const trashedAfter = (deletedDaysAgo: number, daysLeft: number) => ({
  deletedAt: new Date(Date.now() - deletedDaysAgo * DAY_MS).toISOString(),
  purgeAt: new Date(Date.now() + (daysLeft - 0.5) * DAY_MS).toISOString(),
});

type Seed = {
  payload: ItemPayloadInput;
  shared?: boolean;
  trashed?: ReturnType<typeof trashedAfter>;
};

function serve(seeds: Seed[], sharedPermission: 'View' | 'Edit' | 'Manage' = 'Manage') {
  const mine = makeTestVault({ id: TEST_VAULT_ID, name: 'My vault', type: 'Personal' });
  const family = makeTestVault({
    id: SHARED_VAULT_ID,
    name: 'Family',
    type: 'Shared',
    colour: '#1E9488',
    permission: sharedPermission,
  });
  setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [mine.vault, family.vault] });

  const records: ItemResponse[] = seeds.map(({ payload, shared, trashed }) =>
    serverItem(encryptNewItem(shared ? family.vault : mine.vault, payload).request, trashed),
  );
  setMockItems(records);
  return records;
}

const renderTrash = () =>
  renderWithProviders(
    <Routes>
      <Route element={<VaultDataLayout />}>
        <Route path="/items/trash" element={<Trash />} />
      </Route>
    </Routes>,
    { route: '/items/trash', preloadedState: { auth: { status: 'signedIn' } } },
  );

const rows = () =>
  within(screen.getByRole('list', { name: 'Items in the trash' })).getAllByRole('listitem');

describe('Trash', () => {
  it('lists the trashed items of every vault, newest first, with when they go', async () => {
    const recent = trashedAfter(2, 28);
    const older = trashedAfter(10, 20);
    serve([
      { payload: login('Gym membership'), trashed: older },
      { payload: login('Old router admin'), shared: true, trashed: recent },
      { payload: login('Netflix') },
    ]);
    renderTrash();

    expect(await screen.findByText('Old router admin')).toBeInTheDocument();
    expect(
      rows().map((row) => within(row).getByText(/Gym membership|Old router admin/).textContent),
    ).toEqual(['Old router admin', 'Gym membership']);
    expect(screen.queryByText('Netflix')).not.toBeInTheDocument();
    expect(within(rows()[0]).getByTitle('Family')).toBeInTheDocument();
    expect(within(rows()[1]).queryByTitle('My vault')).not.toBeInTheDocument();
    expect(
      within(rows()[1]).getByText(
        `Deleted ${day(older.deletedAt)}. Gone on ${day(older.purgeAt)}. 20 days left.`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Trash' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/items');
  });

  it('explains the retention period the server uses', async () => {
    serve([{ payload: login('Gym membership'), trashed: trashedAfter(1, 29) }]);
    renderTrash();

    expect(
      await screen.findByText(
        /Items are deleted for good 30 days after they're moved to the trash/,
      ),
    ).toBeInTheDocument();
  });

  it('says so when the trash is empty', async () => {
    serve([{ payload: login('Netflix') }]);
    renderTrash();

    expect(await screen.findByText('Trash is empty.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Items in the trash' })).not.toBeInTheDocument();
  });

  it('shows skeleton rows while loading', async () => {
    serve([{ payload: login('Gym membership'), trashed: trashedAfter(1, 29) }]);
    renderTrash();

    expect(screen.getByLabelText('Loading the trash')).toHaveAttribute('aria-busy', 'true');
    expect(await screen.findByText('Gym membership')).toBeInTheDocument();
  });

  it('restores an item: it leaves the trash unchanged', async () => {
    const [gym] = serve([
      { payload: login('Gym membership'), trashed: trashedAfter(1, 29) },
      { payload: login('Old router admin'), shared: true, trashed: trashedAfter(2, 28) },
    ]);
    const { user } = renderTrash();

    await user.click(await screen.findByRole('button', { name: 'Restore Gym membership' }));

    expect(await screen.findByText('Item restored.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Gym membership')).not.toBeInTheDocument());
    expect(screen.getByText('Old router admin')).toBeInTheDocument();
    const restored = getMockItems().find((item) => item.id === gym.id)!;
    expect(restored.deletedAt).toBeNull();
    expect(restored.encryptedPayload).toBe(gym.encryptedPayload);
    expect(restored.revision).toBe(gym.revision);
  });

  it('deletes for good only after a confirmation', async () => {
    const [gym, router] = serve([
      { payload: login('Gym membership'), trashed: trashedAfter(1, 29) },
      { payload: login('Old router admin'), trashed: trashedAfter(2, 28) },
    ]);
    const { user } = renderTrash();

    await user.click(
      await screen.findByRole('button', { name: 'More actions for Gym membership' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Delete now' }));
    expect(
      await screen.findByText(/Delete “Gym membership” for good\? This can't be undone/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(getMockItems().map((item) => item.id)).toEqual([gym.id, router.id]);

    await user.click(
      await screen.findByRole('button', { name: 'More actions for Gym membership' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Delete now' }));
    await user.click(await screen.findByRole('button', { name: 'Delete for good' }));

    expect(await screen.findByText('Item deleted for good.')).toBeInTheDocument();
    expect(getMockItems().map((item) => item.id)).toEqual([router.id]);
    await waitFor(() => expect(screen.queryByText('Gym membership')).not.toBeInTheDocument());
  });

  it('hides Restore and Delete now for items of a vault the member can only view', async () => {
    serve(
      [
        { payload: login('Gym membership'), trashed: trashedAfter(1, 29) },
        { payload: login('Old router admin'), shared: true, trashed: trashedAfter(2, 28) },
      ],
      'View',
    );
    renderTrash();

    expect(await screen.findByText('Old router admin')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Restore Old router admin' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'More actions for Old router admin' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restore Gym membership' })).toBeInTheDocument();
  });

  it('lists a damaged item under a generic name and still lets it be deleted', async () => {
    const [good, damaged] = serve([
      { payload: login('Gym membership'), trashed: trashedAfter(1, 29) },
      { payload: login('Broken'), trashed: trashedAfter(2, 28) },
    ]);
    setMockItems([
      good,
      { ...damaged, encryptedPayload: btoa('definitely not a valid payload at all') },
    ]);
    const { user } = renderTrash();

    expect(await screen.findByText("This item can't be opened")).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: "More actions for This item can't be opened" }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Delete now' }));
    await user.click(await screen.findByRole('button', { name: 'Delete for good' }));

    await waitFor(() => expect(getMockItems().map((item) => item.id)).toEqual([good.id]));
  });
});
