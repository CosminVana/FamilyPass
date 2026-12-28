import { screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { renderWithProviders } from '~/test';
import { unlockTestKeyRing } from '~/test/crypto';
import { makeTestPerson, RADU_ID, serveKeyRingAccount, servePeople } from '~/test/people';

import { keyChangedPath, useContacts, usePersonResolver } from '../useContacts';

const ResolveRadu = () => {
  const resolve = usePersonResolver();
  const { contacts, status } = useContacts();
  const [state, setState] = useState('');

  return (
    <>
      <p>contacts: {status}</p>
      <p>pins: {contacts.size}</p>
      <button
        onClick={async () => {
          const result = await resolve({ userId: RADU_ID });
          setState(result.status === 'found' ? result.person.state : result.status);
        }}
      >
        Resolve
      </button>
      <p>state: {state}</p>
    </>
  );
};

const KeyChangedStub = () => <h1>Key changed stub</h1>;

const setup = () =>
  renderWithProviders(<ResolveRadu />, {
    route: '/vaults/v1?tab=people',
    routes: [{ path: '/people/:userId/key-changed', element: <KeyChangedStub /> }],
    preloadedState: { auth: { status: 'signedIn' } },
  });

const pinThenRotate = async (user: ReturnType<typeof setup>['user']) => {
  await user.click(screen.getByRole('button', { name: 'Resolve' }));
  expect(await screen.findByText('state: new')).toBeInTheDocument();
  servePeople(makeTestPerson({ label: 'radu-new-keys', accountKeyVersion: 2 }));
};

beforeEach(async () => {
  await unlockTestKeyRing();
  serveKeyRingAccount();
  servePeople(makeTestPerson());
});
afterEach(() => keyRing.lock());

describe('useContacts', () => {
  it('loads the pins when first used', async () => {
    setup();

    expect(await screen.findByText('contacts: ready')).toBeInTheDocument();
    expect(screen.getByText('pins: 0')).toBeInTheDocument();
  });
});

describe('usePersonResolver', () => {
  it('opens the changed key page the first time a fingerprint is found changed, with the way back', async () => {
    const { user } = setup();
    await pinThenRotate(user);

    await user.click(screen.getByRole('button', { name: 'Resolve' }));

    expect(await screen.findByRole('heading', { name: 'Key changed stub' })).toBeInTheDocument();
  });

  it('opens the changed key page only once per session per person', async () => {
    const first = setup();
    await pinThenRotate(first.user);
    await first.user.click(screen.getByRole('button', { name: 'Resolve' }));
    await screen.findByRole('heading', { name: 'Key changed stub' });
    first.unmount();

    const second = setup();
    await second.user.click(screen.getByRole('button', { name: 'Resolve' }));

    expect(await screen.findByText('state: changed')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Key changed stub' })).not.toBeInTheDocument();
  });

  it('opens the changed key page again in the next session', async () => {
    const first = setup();
    await pinThenRotate(first.user);
    await first.user.click(screen.getByRole('button', { name: 'Resolve' }));
    await screen.findByRole('heading', { name: 'Key changed stub' });
    first.unmount();

    keyRing.lock();
    await unlockTestKeyRing();
    const second = setup();
    await second.user.click(screen.getByRole('button', { name: 'Resolve' }));

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Key changed stub' })).toBeInTheDocument(),
    );
  });

  it('does not open the changed key page for a person whose fingerprint matches', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: 'Resolve' }));
    await screen.findByText('state: new');

    await user.click(screen.getByRole('button', { name: 'Resolve' }));

    expect(await screen.findByText('state: match')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Key changed stub' })).not.toBeInTheDocument();
  });

  it('builds the changed key page path with a safe return address', () => {
    expect(keyChangedPath(RADU_ID, '/vaults/v1?tab=people')).toBe(
      `/people/${RADU_ID}/key-changed?returnTo=%2Fvaults%2Fv1%3Ftab%3Dpeople`,
    );
  });
});
