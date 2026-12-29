import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { type AccountKeysResponse, type VaultMemberResponse } from '~/store';
import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { TEST_OTHER_USER_ID, TEST_USER_ID, TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { setMockServerAccount } from '~/test/handlers/account';
import { setMockVaultMembers } from '~/test/handlers/vaults';
import { makeTestVault, testVaultSummary } from '~/test/items';
import { server } from '~/test/server';

import { VaultPeople } from '../component';

const STRANGER_ID = '12345678-90ab-4cde-8f01-234567890abc';
const INVITED_ID = 'cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee';

const member = (
  userId: string,
  email: string,
  overrides: Partial<VaultMemberResponse> = {},
): VaultMemberResponse => ({
  userId,
  email,
  displayName: null,
  permission: 'View',
  status: 'Active',
  invitedByUserId: TEST_USER_ID,
  expiresAt: null,
  ...overrides,
});

const vault = testVaultSummary({
  id: TEST_VAULT_ID,
  name: 'Streaming',
  ownerUserId: TEST_USER_ID,
  roster: [
    { userId: TEST_USER_ID, permission: 'manage', fingerprint: 'f1' },
    { userId: TEST_OTHER_USER_ID, permission: 'view', fingerprint: 'f2' },
    { userId: INVITED_ID, permission: 'edit', fingerprint: 'f3' },
  ],
});

beforeEach(async () => {
  await unlockTestKeyRing();
  setMockServerAccount({
    keys: {} as AccountKeysResponse,
    vaults: [makeTestVault({ name: 'Streaming' }).vault],
  });
});
afterEach(() => keyRing.lock());

const rows = async () =>
  within(await screen.findByRole('list', { name: 'People' })).getAllByRole('listitem');

describe('VaultPeople', () => {
  it('lists the members with their status and permission', async () => {
    setMockVaultMembers(TEST_VAULT_ID, [
      member(TEST_USER_ID, 'me@example.com', { displayName: 'Cosmin', permission: 'Manage' }),
      member(TEST_OTHER_USER_ID, 'ana@example.com', {
        displayName: 'Ana Vana',
        expiresAt: '2027-03-31T00:00:00Z',
      }),
      member(INVITED_ID, 'radu@example.com', { permission: 'Edit', status: 'Invited' }),
    ]);

    renderWithProviders(<VaultPeople vault={vault} currentUserId={TEST_USER_ID} />);

    const [me, ana, radu] = await rows();
    expect(me).toHaveTextContent('Cosmin (you)');
    expect(me).toHaveTextContent('Owner');
    expect(within(me).getByText('Manage')).toBeInTheDocument();
    expect(ana).toHaveTextContent('ana@example.com · Until 31 Mar 2027');
    expect(within(ana).getByText('Can view')).toBeInTheDocument();
    expect(radu).toHaveTextContent('Waiting for radu@example.com to accept');
    expect(within(radu).getByText('Can edit')).toBeInTheDocument();
    [me, ana, radu].forEach((row) => expect(row).not.toHaveAttribute('data-issue'));
    expect(screen.getByText('Everyone here can read every item in Streaming.')).toBeInTheDocument();
  });

  it('marks someone the server lists but no manager added, and a changed permission', async () => {
    setMockVaultMembers(TEST_VAULT_ID, [
      member(TEST_USER_ID, 'me@example.com', { permission: 'Manage' }),
      member(TEST_OTHER_USER_ID, 'ana@example.com', { permission: 'Manage' }),
      member(STRANGER_ID, 'mallory@example.com'),
    ]);

    renderWithProviders(<VaultPeople vault={vault} currentUserId={TEST_USER_ID} />);

    const [me, ana, mallory] = await rows();
    expect(me).not.toHaveAttribute('data-issue');
    expect(ana).toHaveAttribute('data-issue', 'permissionDiffers');
    expect(ana).toHaveTextContent("This permission isn't the one a manager set.");
    expect(mallory).toHaveAttribute('data-issue', 'notInRoster');
    expect(mallory).toHaveTextContent("Not added by a manager. They won't get the key.");
  });

  it('offers to try again when the members fail to load', async () => {
    server.use(
      http.get(
        `${MOCK_BASE_URL}/vaults/:vaultId/members`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    );

    renderWithProviders(<VaultPeople vault={vault} currentUserId={TEST_USER_ID} />);

    expect(
      await screen.findByText("The people in this vault couldn't be loaded."),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
