import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { SessionResponse } from '~/store';
import { renderWithProviders } from '~/test';
import { setMockSessions } from '~/test/handlers/account';

import { Settings } from '../component';

const session = (isCurrent: boolean, isNewDevice = false): SessionResponse => ({
  id: crypto.randomUUID(),
  deviceName: 'Laptop',
  browser: 'Firefox',
  operatingSystem: 'Windows',
  createdAt: '2026-12-01T00:00:00Z',
  lastUsedAt: '2026-12-01T00:00:00Z',
  isCurrent,
  isNewDevice,
});

const setup = () =>
  renderWithProviders(<Settings />, {
    route: '/settings',
    preloadedState: { auth: { status: 'signedIn' } },
  });

describe('Settings (devices entry)', () => {
  it('links to the devices screen with the number of signed-in devices', async () => {
    setMockSessions([session(true), session(false)]);
    setup();

    expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    const link = await screen.findByRole('link', {
      name: /Devices and sessions.*2 signed-in devices/,
    });
    expect(link).toHaveAttribute('href', '/settings/devices');
    expect(screen.queryByText(/A new device signed in recently/)).not.toBeInTheDocument();
  });

  it('points out a new device that signed in recently', async () => {
    setMockSessions([session(true), session(false, true)]);
    setup();

    expect(
      await screen.findByText('A new device signed in recently. Check it.'),
    ).toBeInTheDocument();
  });

  it('links to Encryption keys', async () => {
    setup();

    expect(await screen.findByRole('link', { name: /Encryption keys/ })).toHaveAttribute(
      'href',
      '/settings/keys',
    );
  });
});
