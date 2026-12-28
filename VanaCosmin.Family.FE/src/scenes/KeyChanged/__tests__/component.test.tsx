import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { contactsStore } from '~/hooks/useContacts';
import { renderWithProviders } from '~/test';
import { unlockTestKeyRing } from '~/test/crypto';
import {
  encryptContacts,
  makeTestPerson,
  RADU_ID,
  serveKeyRingAccount,
  servePeople,
} from '~/test/people';

import { KeyChanged } from '../component';

const radu = () => makeTestPerson({ displayName: 'Radu Ionescu' });
const raduNewKeys = () =>
  makeTestPerson({ label: 'radu-new-keys', accountKeyVersion: 2, displayName: 'Radu Ionescu' });

const pinRadu = () =>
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

const renderKeyChanged = () =>
  renderWithProviders(
    <Routes>
      <Route path="/people/:userId/key-changed" element={<KeyChanged />} />
      <Route path="/people/:userId/verify" element={<h1>Compare stub</h1>} />
      <Route path="/vaults/v1" element={<h1>Vault stub</h1>} />
    </Routes>,
    {
      route: `/people/${RADU_ID}/key-changed?returnTo=%2Fvaults%2Fv1`,
      preloadedState: { auth: { status: 'signedIn' } },
    },
  );

beforeEach(async () => {
  await unlockTestKeyRing();
  pinRadu();
});
afterEach(() => keyRing.lock());

describe('KeyChanged', () => {
  it('warns that the fingerprint changed and shows the new one', async () => {
    servePeople(raduNewKeys());
    renderKeyChanged();

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: "Radu Ionescu's fingerprint has changed",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/your device won't give Radu Ionescu the key to any vault/),
    ).toBeInTheDocument();
    const groups = within(screen.getByRole('list', { name: "Radu Ionescu's new fingerprint" }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(groups).toEqual(raduNewKeys().fingerprint.split(' '));
    expect(screen.getByText('You verified the previous one on 2 Dec 2026.')).toBeInTheDocument();
  });

  it('"Compare fingerprints" opens the verification page with the same way back; "Not now" goes back', async () => {
    servePeople(raduNewKeys());
    const { user } = renderKeyChanged();

    expect(await screen.findByRole('link', { name: 'Not now' })).toHaveAttribute(
      'href',
      '/vaults/v1',
    );
    expect(screen.getByRole('link', { name: 'Compare fingerprints' })).toHaveAttribute(
      'href',
      `/people/${RADU_ID}/verify?returnTo=%2Fvaults%2Fv1`,
    );
    await user.click(screen.getByRole('link', { name: 'Compare fingerprints' }));
    expect(await screen.findByRole('heading', { name: 'Compare stub' })).toBeInTheDocument();
  });

  it('counts as the one warning of this session for the person', async () => {
    servePeople(raduNewKeys());
    renderKeyChanged();
    await screen.findByRole('heading', { level: 2, name: /fingerprint has changed/ });

    expect(contactsStore.takeKeyChangedNotice(RADU_ID)).toBe(false);
  });

  it('says nothing changed when the fingerprint matches the pin', async () => {
    servePeople(radu());
    renderKeyChanged();

    expect(
      await screen.findByText(
        "Radu Ionescu's fingerprint matches the one you pinned. Nothing changed.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /has changed/ })).not.toBeInTheDocument();
  });
});
