import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fromBase64, keyRing, toBase64 } from '~/crypto';
import {
  decryptItems,
  encryptItemEdit,
  encryptNewItem,
  type ItemPayloadInput,
  VaultDataLayout,
} from '~/features/VaultData';
import type { AccountKeysResponse, ItemRevisionResponse, VaultMemberResponse } from '~/store';
import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { TEST_USER_ID, TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { setMockServerAccount } from '~/test/handlers/account';
import {
  getMockItems,
  getMockRevisions,
  setMockItems,
  setMockRevisions,
} from '~/test/handlers/items';
import { setMockVaultMembers } from '~/test/handlers/vaults';
import { makeTestVault, serverItem } from '~/test/items';
import { server } from '~/test/server';

import { ItemHistoryScene } from '../component';

const damage = (base64: string) => {
  const bytes = fromBase64(base64);
  bytes[bytes.length - 20] ^= 0xff;
  return toBase64(bytes);
};

const OTHER_USER_ID = '99999999-8888-4777-8666-555555555555';
const FORMER_USER_ID = '12345678-90ab-4cde-8f01-234567890abc';

const vaultMember = (userId: string, email: string, displayName: string): VaultMemberResponse => ({
  userId,
  email,
  displayName,
  permission: 'Edit',
  status: 'Active',
  invitedByUserId: TEST_USER_ID,
  expiresAt: null,
});

beforeEach(async () => {
  await unlockTestKeyRing();
});

afterEach(() => {
  keyRing.lock();
});

const base: ItemPayloadInput = {
  type: 'login',
  title: 'ING Bank',
  username: 'cosmin.vana',
  password: 'first-password',
  urls: ['homebank.ing.ro'],
  notes: '',
};

function serve(
  payloads: ItemPayloadInput[],
  {
    permission = 'Manage',
    editors = [],
    type = 'Personal',
  }: { permission?: string; editors?: string[]; type?: 'Personal' | 'Shared' | 'Family' } = {},
) {
  const mine = makeTestVault({
    id: TEST_VAULT_ID,
    name: 'My vault',
    type,
    permission: permission as 'View' | 'Edit' | 'Manage',
  });
  setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [mine.vault] });

  const created = encryptNewItem(mine.vault, payloads[0]);
  let current = serverItem(created.request, { updatedAt: '2026-01-01T10:00:00Z' });
  const revisions: ItemRevisionResponse[] = [];
  payloads.slice(1).forEach((payload, index) => {
    revisions.unshift({
      revision: current.revision,
      encryptedPayload: current.encryptedPayload,
      createdByUserId: current.updatedByUserId,
      createdAt: current.updatedAt,
    });
    const edit = encryptItemEdit(mine.vault, current, payload);
    current = {
      ...current,
      encryptedPayload: edit.encryptedPayload,
      revision: edit.revision,
      rowVersion: btoa(`0000000${edit.revision}`),
      updatedAt: `2026-0${index + 2}-01T10:00:00Z`,
      updatedByUserId: editors[index] ?? TEST_USER_ID,
    };
  });

  setMockItems([current]);
  setMockRevisions(current.id, revisions);
  return { mine, current, revisions };
}

const renderHistory = (itemId: string) =>
  renderWithProviders(
    <Routes>
      <Route element={<VaultDataLayout />}>
        <Route path="/items/:itemId/history" element={<ItemHistoryScene />} />
        <Route path="/items/:itemId" element={<h1>Item details stub</h1>} />
        <Route path="/items" element={<h1>Items stub</h1>} />
      </Route>
    </Routes>,
    { route: `/items/${itemId}/history`, preloadedState: { auth: { status: 'signedIn' } } },
  );

const versionList = async () => within(await screen.findByRole('list', { name: 'Versions' }));

describe('ItemHistory', () => {
  it('lists the current version and the three earlier ones after three password changes', async () => {
    const { current } = serve([
      base,
      { ...base, password: 'second-password' },
      { ...base, password: 'third-password' },
      { ...base, password: 'fourth-password' },
    ]);
    renderHistory(current.id);

    const list = await versionList();

    expect(screen.getByRole('heading', { level: 1, name: 'History of ING Bank' })).toBeVisible();
    expect(list.getAllByRole('listitem')).toHaveLength(4);
    expect(list.getAllByText('Password changed')).toHaveLength(3);
    expect(list.getByText('Item created')).toBeVisible();
    expect(list.getByText('Current')).toBeVisible();
    expect(list.getAllByRole('button', { name: /^Restore the version from/ })).toHaveLength(3);
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute(
      'href',
      `/items/${current.id}`,
    );
  });

  it('summarizes what changed in each version, including websites and custom fields', async () => {
    const { current } = serve([
      base,
      { ...base, urls: ['homebank.ing.ro', 'ing.ro'] },
      {
        ...base,
        urls: ['homebank.ing.ro', 'ing.ro'],
        username: 'cosmin',
        notes: 'Token in drawer',
      },
      {
        ...base,
        urls: ['homebank.ing.ro', 'ing.ro'],
        username: 'cosmin',
        notes: 'Token in drawer',
        customFields: [{ name: 'PIN', value: '1234', hidden: true }],
      },
    ]);
    renderHistory(current.id);

    const list = await versionList();

    expect(list.getByText('Custom field added')).toBeVisible();
    expect(list.getByText('Username and notes changed')).toBeVisible();
    expect(list.getByText('Website added')).toBeVisible();
    expect(list.getByText('Item created')).toBeVisible();
  });

  it('says who saved each version', async () => {
    const { current } = serve([base, { ...base, password: 'b' }, { ...base, password: 'c' }], {
      editors: [OTHER_USER_ID, TEST_USER_ID],
    });
    renderHistory(current.id);

    const list = await versionList();

    expect(list.getAllByText(/^You, /)).toHaveLength(2);
    expect(list.getAllByText(/^Another member, /)).toHaveLength(1);
  });

  it('names the members of a shared vault, and a former member as another member', async () => {
    const { current } = serve(
      [base, { ...base, password: 'b' }, { ...base, password: 'c' }, { ...base, password: 'd' }],
      { type: 'Shared', editors: [OTHER_USER_ID, FORMER_USER_ID, TEST_USER_ID] },
    );
    setMockVaultMembers(TEST_VAULT_ID, [
      vaultMember(TEST_USER_ID, 'me@example.com', 'Cosmin'),
      vaultMember(OTHER_USER_ID, 'ana@example.com', 'Ana Vana'),
    ]);
    renderHistory(current.id);

    const list = await versionList();

    await waitFor(() => expect(list.getAllByText(/^Ana Vana, /)).toHaveLength(1));
    expect(list.getAllByText(/^You, /)).toHaveLength(2);
    expect(list.getAllByText(/^Another member, /)).toHaveLength(1);
  });

  it('previews the newest earlier version with its secrets masked until revealed', async () => {
    const { current } = serve([
      { ...base, password: 'first-password' },
      { ...base, password: 'second-password', notes: 'second notes' },
      { ...base, password: 'third-password', notes: 'third notes' },
    ]);
    const { user } = renderHistory(current.id);
    await versionList();

    expect(await screen.findByRole('heading', { name: /^Version from/ })).toBeVisible();
    expect(screen.getByText('second notes')).toBeVisible();
    expect(screen.getByText('cosmin.vana')).toBeVisible();
    expect(screen.getByRole('img', { name: 'Password hidden' })).toBeVisible();
    expect(document.body.textContent).not.toContain('second-password');

    await user.click(screen.getByRole('button', { name: 'Show Password' }));
    expect(document.body.textContent).toContain('second-password');
    expect(document.body.textContent).not.toContain('third-password');
    expect(document.body.textContent).not.toContain('first-password');

    const list = await versionList();
    await user.click(list.getAllByRole('button', { name: /Item created/ })[0]);
    expect(screen.queryByText('second notes')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Password hidden' })).toBeVisible();
  });

  it('restores version 2 as a new current revision and keeps every earlier version listed', async () => {
    const { current, mine } = serve([
      { ...base, password: 'first-password' },
      { ...base, password: 'second-password' },
      { ...base, password: 'third-password' },
      { ...base, password: 'fourth-password' },
    ]);
    const { user } = renderHistory(current.id);
    const list = await versionList();

    await user.click(list.getAllByRole('button', { name: /^Restore the version from/ })[1]);
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/^Restore the version from .*\? It is saved as a new version/),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Restore' }));

    expect(
      await screen.findByText('Version restored. It is now the current version.'),
    ).toBeVisible();
    const [stored] = getMockItems();
    expect(stored.revision).toBe(5);
    expect(stored.rowVersion).not.toBe(current.rowVersion);
    expect(stored.encryptedItemKey).toBe(current.encryptedItemKey);
    expect(JSON.stringify(stored)).not.toContain('second-password');
    const [reopened] = await decryptItems(mine.vault, [stored]);
    expect(reopened.status === 'ok' && reopened.payload.password).toBe('second-password');

    await waitFor(async () =>
      expect((await versionList()).getAllByRole('listitem')).toHaveLength(5),
    );
    expect((await versionList()).getAllByText('Item created')).toHaveLength(1);
  });

  it('restores from the preview button too', async () => {
    const { current, mine } = serve([
      { ...base, password: 'first-password' },
      { ...base, password: 'second-password' },
    ]);
    const { user } = renderHistory(current.id);
    await versionList();

    await user.click(await screen.findByRole('button', { name: 'Restore this version' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restore' }),
    );

    await screen.findByText('Version restored. It is now the current version.');
    const [reopened] = await decryptItems(mine.vault, getMockItems());
    expect(reopened.status === 'ok' && reopened.payload.password).toBe('first-password');
    expect(getMockItems()[0].revision).toBe(3);
  });

  it('does not change anything when the restore is cancelled', async () => {
    const { current } = serve([base, { ...base, password: 'second-password' }]);
    const { user } = renderHistory(current.id);
    const list = await versionList();

    await user.click(list.getByRole('button', { name: /^Restore the version from/ }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(getMockItems()[0].revision).toBe(2);
  });

  it('hides Restore from a member who can only view', async () => {
    const { current } = serve([base, { ...base, password: 'second-password' }], {
      permission: 'View',
    });
    renderHistory(current.id);

    const list = await versionList();

    expect(list.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Restore/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^Version from/ })).toBeVisible();
  });

  it('explains when an item has no earlier versions', async () => {
    const { current } = serve([base]);
    renderHistory(current.id);

    expect(await screen.findByText('No earlier versions yet.')).toBeVisible();
    expect((await versionList()).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: /^Version from/ })).not.toBeInTheDocument();
  });

  it('marks a damaged version and still shows the others', async () => {
    const { current, revisions } = serve([
      base,
      { ...base, password: 'second-password' },
      { ...base, password: 'third-password' },
    ]);
    const damaged = revisions[0];
    setMockRevisions(current.id, [
      {
        ...damaged,
        encryptedPayload: damage(damaged.encryptedPayload),
      },
      revisions[1],
    ]);
    const { user } = renderHistory(current.id);

    const list = await versionList();

    expect(list.getByText("Can't be opened")).toBeVisible();
    expect(list.getAllByRole('button', { name: /^Restore the version from/ })).toHaveLength(1);
    expect(await screen.findByText(/This version is damaged/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Restore this version' })).not.toBeInTheDocument();

    await user.click(list.getByRole('button', { name: /Item created/ }));
    expect(screen.getByRole('button', { name: 'Restore this version' })).toBeVisible();
  });

  it('says so when someone saved in the meantime, and changes nothing', async () => {
    const { current } = serve([base, { ...base, password: 'second-password' }]);
    server.use(
      http.put(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id`, () =>
        HttpResponse.json(
          { isValid: false, errors: { Conflict: ['Someone else changed this item.'] } },
          { status: 409 },
        ),
      ),
    );
    const { user } = renderHistory(current.id);
    const list = await versionList();

    await user.click(list.getByRole('button', { name: /^Restore the version from/ }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restore' }),
    );

    expect(await screen.findByText(/Someone else changed this item just now/)).toBeVisible();
    expect(getMockItems()[0].revision).toBe(2);
  });

  it('reports a failed restore', async () => {
    const { current } = serve([base, { ...base, password: 'second-password' }]);
    server.use(
      http.put(
        `${MOCK_BASE_URL}/vaults/:vaultId/items/:id`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    const { user } = renderHistory(current.id);
    const list = await versionList();

    await user.click(list.getByRole('button', { name: /^Restore the version from/ }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Restore' }),
    );

    expect(await screen.findByText(/We couldn't restore this version/)).toBeVisible();
  });

  it('offers a retry when the history cannot be loaded', async () => {
    const { current } = serve([base, { ...base, password: 'second-password' }]);
    let failing = true;
    server.use(
      http.get(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id/revisions`, () =>
        failing
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json(getMockRevisions(current.id)),
      ),
    );
    const { user } = renderHistory(current.id);

    expect(await screen.findByText(/We couldn't load the history/)).toBeVisible();
    failing = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect((await versionList()).getAllByRole('listitem')).toHaveLength(2);
  });

  it('says so when the item does not exist', async () => {
    serve([base]);
    renderHistory('00000000-0000-4000-8000-000000000000');

    expect(await screen.findByRole('heading', { name: "We can't find this item" })).toBeVisible();
  });

  it('does not open a damaged item', async () => {
    const { current } = serve([base]);
    setMockItems([{ ...current, encryptedPayload: damage(current.encryptedPayload) }]);
    renderHistory(current.id);

    expect(await screen.findByRole('heading', { name: "This item can't be opened" })).toBeVisible();
  });
});
