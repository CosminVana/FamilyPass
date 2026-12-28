import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { unlockTestKeyRing } from '~/test/crypto';
import { getMockActivity, getMockServerAccount } from '~/test/handlers/account';
import {
  decryptContacts,
  encryptContacts,
  makeTestPerson,
  RADU_ID,
  serveKeyRingAccount,
  servePeople,
  withBadSignature,
} from '~/test/people';
import { server } from '~/test/server';

import { VerifyKey } from '../component';

const radu = () => makeTestPerson({ displayName: 'Radu Ionescu' });

const renderVerify = (userId = RADU_ID, search = '?returnTo=%2Fvaults%2Fv1') =>
  renderWithProviders(
    <Routes>
      <Route path="/people/:userId/verify" element={<VerifyKey />} />
      <Route path="/vaults/v1" element={<h1>Vault stub</h1>} />
      <Route path="/vaults" element={<h1>Vaults stub</h1>} />
      <Route path="/settings/keys" element={<h1>Encryption keys stub</h1>} />
    </Routes>,
    {
      route: `/people/${userId}/verify${search}`,
      preloadedState: { auth: { status: 'signedIn' } },
    },
  );

const pins = () => decryptContacts(getMockServerAccount()!.keys.encryptedContacts);

const shownGroups = async () =>
  within(await screen.findByRole('list', { name: "Radu Ionescu's fingerprint" }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

beforeEach(async () => {
  await unlockTestKeyRing();
  serveKeyRingAccount();
  servePeople(radu());
});
afterEach(() => keyRing.lock());

describe('VerifyKey', () => {
  it("shows the person's fingerprint as 8 groups of 5 digits, not compared yet", async () => {
    renderVerify();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Compare fingerprints' }),
    ).toBeInTheDocument();
    expect(await shownGroups()).toEqual(radu().fingerprint.split(' '));
    expect(screen.getByRole('heading', { level: 2, name: 'Radu Ionescu' })).toBeInTheDocument();
    expect(screen.getByText('radu@example.com')).toBeInTheDocument();
    expect(screen.getByText('Not compared')).toBeInTheDocument();
    expect(screen.queryByText(/You can skip this/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/vaults/v1');
    expect(pins().size).toBe(0);
  });

  it('"Mark as verified" pins the fingerprint as verified', async () => {
    const { user } = renderVerify();
    await shownGroups();

    await user.click(screen.getByRole('button', { name: 'Mark as verified' }));

    expect(await screen.findByText('Fingerprint verified')).toBeInTheDocument();
    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(pins().get(RADU_ID)).toMatchObject({
      fingerprint: radu().fingerprint,
      trust: 'verified',
    });
    await user.click(screen.getByRole('link', { name: 'Done' }));
    expect(await screen.findByRole('heading', { name: 'Vault stub' })).toBeInTheDocument();
  });

  it('"They don\'t match" pins nothing trusted, blocks the keys and reports the mismatch', async () => {
    const { user } = renderVerify();
    await shownGroups();

    await user.click(screen.getByRole('button', { name: "They don't match" }));

    expect(await screen.findByText("Don't share with Radu Ionescu for now")).toBeInTheDocument();
    expect(screen.getByText("Doesn't match")).toBeInTheDocument();
    expect(pins().get(RADU_ID)).toMatchObject({
      fingerprint: radu().fingerprint,
      trust: 'rejected',
    });
    expect(getMockActivity()).toEqual([{ action: 'fingerprintMismatch', targetUserId: RADU_ID }]);
    expect(
      screen.queryByText(/couldn't be added to your security activity/),
    ).not.toBeInTheDocument();
  });

  it('still blocks the keys when the mismatch report fails, and says so', async () => {
    server.use(
      http.post(`${MOCK_BASE_URL}/account/activity`, () => new HttpResponse(null, { status: 500 })),
    );
    const { user } = renderVerify();
    await shownGroups();

    await user.click(screen.getByRole('button', { name: "They don't match" }));

    expect(
      await screen.findByText(/couldn't be added to your security activity/),
    ).toBeInTheDocument();
    expect(pins().get(RADU_ID)?.trust).toBe('rejected');
  });

  it('keeps the choice open when saving fails', async () => {
    const { user } = renderVerify();
    await shownGroups();
    server.use(
      http.put(`${MOCK_BASE_URL}/account/contacts`, () => new HttpResponse(null, { status: 500 })),
    );

    await user.click(screen.getByRole('button', { name: 'Mark as verified' }));

    expect(
      await screen.findByText("Your choice couldn't be saved. Try again."),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark as verified' })).toBeEnabled();
    expect(pins().size).toBe(0);
  });

  it('shows the new fingerprint of a person whose keys changed', async () => {
    serveKeyRingAccount(
      encryptContacts(
        new Map([
          [
            RADU_ID,
            {
              fingerprint: radu().fingerprint,
              trust: 'verified' as const,
              pinnedAt: '2026-11-20T10:00:00Z',
              verifiedAt: '2026-12-02T10:00:00Z',
            },
          ],
        ]),
      ),
    );
    servePeople(
      makeTestPerson({ label: 'radu-new-keys', accountKeyVersion: 2, displayName: 'Radu Ionescu' }),
    );

    renderVerify();

    expect(await screen.findByText(/This is Radu Ionescu's new fingerprint/)).toBeInTheDocument();
    expect(screen.getByText('Changed')).toBeInTheDocument();
    expect(await shownGroups()).toEqual(
      makeTestPerson({ label: 'radu-new-keys', accountKeyVersion: 2 }).fingerprint.split(' '),
    );
  });

  it('treats keys with a bad self-signature as an attack: a warning and nothing pinned', async () => {
    servePeople(withBadSignature(radu()));

    renderVerify();

    expect(await screen.findByText('These keys failed the security check')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as verified' })).not.toBeInTheDocument();
    expect(getMockServerAccount()!.keys.encryptedContacts).toBeNull();
  });

  it('says so for someone who is not available (404 or not a user ID)', async () => {
    renderVerify('7a7a7a7a-0000-4000-8000-0000000000ff');
    expect(await screen.findByText(/This person isn't available/)).toBeInTheDocument();
  });

  it('goes back to Vaults without a return address', async () => {
    renderVerify(RADU_ID, '');
    await shownGroups();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/vaults');
  });

  it('refuses an outside return address', async () => {
    renderVerify(RADU_ID, '?returnTo=https%3A%2F%2Fevil.example');
    await shownGroups();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/items');
  });
});
