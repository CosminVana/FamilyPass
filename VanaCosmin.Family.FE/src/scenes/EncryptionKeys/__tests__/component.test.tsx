import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fingerprint, keyRing } from '~/crypto';
import { renderWithProviders } from '~/test';
import { makeTestAccount, TEST_USER_ID, unlockTestKeyRing } from '~/test/crypto';

import { EncryptionKeys } from '../component';

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

describe('EncryptionKeys (own fingerprint)', () => {
  it("shows the user's own fingerprint for others to compare", () => {
    const me = makeTestAccount();
    renderWithProviders(<EncryptionKeys />, {
      route: '/settings/keys',
      preloadedState: { auth: { status: 'signedIn' } },
    });

    expect(screen.getByRole('heading', { level: 1, name: 'Encryption keys' })).toBeInTheDocument();
    expect(screen.getByText(/People compare these numbers/)).toBeInTheDocument();
    const groups = within(screen.getByRole('list', { name: 'Your fingerprint' }))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(groups.join(' ')).toBe(fingerprint(TEST_USER_ID, me.encPublicKey, me.sigPublicKey));
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/settings');
  });

  it('shows no fingerprint once the key ring is locked', async () => {
    renderWithProviders(<EncryptionKeys />, {
      route: '/settings/keys',
      preloadedState: { auth: { status: 'signedIn' } },
    });

    expect(screen.getByRole('list', { name: 'Your fingerprint' })).toBeInTheDocument();
    act(() => keyRing.lock());

    await waitFor(() =>
      expect(screen.queryByRole('list', { name: 'Your fingerprint' })).not.toBeInTheDocument(),
    );
  });
});
