import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import type { SessionResponse } from '~/store';
import { renderWithProviders } from '~/test';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { unlockTestKeyRing } from '~/test/crypto';
import { getMockSessions, setMockSessions } from '~/test/handlers/account';
import { server } from '~/test/server';

import { Devices } from '../component';

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const session = (overrides: Partial<SessionResponse>): SessionResponse => ({
  id: crypto.randomUUID(),
  deviceName: null,
  browser: 'Chrome',
  operatingSystem: 'Windows',
  createdAt: hoursAgo(240),
  lastUsedAt: hoursAgo(1),
  isCurrent: false,
  isNewDevice: false,
  ...overrides,
});

const CURRENT = session({
  deviceName: 'Chrome on Windows',
  isCurrent: true,
  lastUsedAt: hoursAgo(0),
});
const PHONE = session({
  deviceName: 'Safari on iOS',
  browser: 'Safari',
  operatingSystem: 'iOS',
  lastUsedAt: hoursAgo(2),
});
const NEW_ANDROID = session({
  deviceName: null,
  browser: 'Chrome',
  operatingSystem: 'Android',
  createdAt: '2026-12-13T03:12:00Z',
  lastUsedAt: hoursAgo(5),
  isNewDevice: true,
});

beforeEach(async () => {
  await unlockTestKeyRing();
});

afterEach(() => {
  keyRing.lock();
});

const setup = () =>
  renderWithProviders(<Devices />, {
    route: '/settings/devices',
    preloadedState: { auth: { status: 'signedIn' } },
  });

const otherDevicesList = () =>
  screen.getByRole('heading', { name: 'Other devices' }).parentElement!
    .nextElementSibling as HTMLElement;

describe('Devices', () => {
  it('shows this device apart from the others, with browser, system and activity', async () => {
    setMockSessions([CURRENT, PHONE]);
    setup();

    expect(await screen.findByText('Safari on iOS')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Devices and sessions' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Chrome on Windows')).toBeInTheDocument();
    expect(screen.getAllByText('This device')).toHaveLength(2);
    expect(screen.getByText(/^Active now\. Signed in/)).toBeInTheDocument();
    expect(screen.getByText(/^Last active 2 hours ago\. Signed in/)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Sign out Chrome on Windows' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out Safari on iOS' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/settings');
    expect(screen.getByRole('link', { name: 'change it' })).toHaveAttribute(
      'href',
      '/settings/master-password',
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('names a device without a device name by its browser and system', async () => {
    setMockSessions([CURRENT, NEW_ANDROID]);
    setup();

    expect(
      await screen.findByRole('button', { name: 'Sign out Chrome on Android' }),
    ).toBeInTheDocument();
  });

  it('says so when no other device is signed in', async () => {
    setMockSessions([CURRENT]);
    setup();

    expect(await screen.findByText('No other devices are signed in.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign out all others' })).not.toBeInTheDocument();
  });

  it('warns about a new device and hides the warning when it was the user', async () => {
    setMockSessions([CURRENT, NEW_ANDROID, PHONE]);
    const { user } = setup();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Was this you?');
    expect(alert).toHaveTextContent('A new device signed in: Chrome on Android, 13 Dec 2026');
    expect(within(otherDevicesList()).getByText('New')).toBeInTheDocument();

    await user.click(within(alert).getByRole('button', { name: 'It was me' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(getMockSessions()).toHaveLength(3);
  });

  it('does not warn about the current device being new', async () => {
    setMockSessions([{ ...CURRENT, isNewDevice: true }, PHONE]);
    setup();

    await screen.findByText('Safari on iOS');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('signs out the new device from the warning after confirmation', async () => {
    setMockSessions([CURRENT, NEW_ANDROID]);
    const { user } = setup();

    await user.click(await screen.findByRole('button', { name: 'Sign it out' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Sign out Chrome on Android?');
    await user.click(within(dialog).getByRole('button', { name: 'Sign out' }));

    expect(await screen.findByText('Chrome on Android was signed out.')).toBeInTheDocument();
    expect(await screen.findByText('No other devices are signed in.')).toBeInTheDocument();
    expect(getMockSessions().map((s) => s.id)).toEqual([CURRENT.id]);
  });

  it('signs out one device with the auth key, after confirmation', async () => {
    let authKey: string | null = null;
    let deleted: string | undefined;
    server.use(
      http.delete(`${MOCK_BASE_URL}/account/sessions/:id`, ({ params, request }) => {
        authKey = request.headers.get('X-Auth-Key');
        deleted = params.id as string;
        setMockSessions(getMockSessions().filter((s) => s.id !== params.id));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    setMockSessions([CURRENT, PHONE]);
    const { user } = setup();

    await user.click(await screen.findByRole('button', { name: 'Sign out Safari on iOS' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sign out' }),
    );

    await waitFor(() => expect(deleted).toBe(PHONE.id));
    expect(authKey).toBeTruthy();
    expect(await screen.findByText('No other devices are signed in.')).toBeInTheDocument();
  });

  it('does nothing when the confirmation is cancelled', async () => {
    let called = false;
    server.use(
      http.delete(`${MOCK_BASE_URL}/account/sessions/:id`, () => {
        called = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    setMockSessions([CURRENT, PHONE]);
    const { user } = setup();

    await user.click(await screen.findByRole('button', { name: 'Sign out Safari on iOS' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(called).toBe(false);
    expect(screen.getByText('Safari on iOS')).toBeInTheDocument();
  });

  it('signs out all other devices after confirmation and keeps this one', async () => {
    setMockSessions([CURRENT, PHONE, NEW_ANDROID]);
    const { user } = setup();

    await user.click(await screen.findByRole('button', { name: 'Sign out all others' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Sign out all 2 other devices?');
    await user.click(within(dialog).getByRole('button', { name: 'Sign out all others' }));

    expect(await screen.findByText('All other devices were signed out.')).toBeInTheDocument();
    expect(await screen.findByText('No other devices are signed in.')).toBeInTheDocument();
    expect(screen.getByText('Chrome on Windows')).toBeInTheDocument();
    expect(getMockSessions().map((s) => s.id)).toEqual([CURRENT.id]);
  });

  it('reports a failed sign-out and keeps the device listed', async () => {
    server.use(
      http.delete(
        `${MOCK_BASE_URL}/account/sessions/:id`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    setMockSessions([CURRENT, PHONE]);
    const { user } = setup();

    await user.click(await screen.findByRole('button', { name: 'Sign out Safari on iOS' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sign out' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't sign the device out");
    expect(screen.getByText('Safari on iOS')).toBeInTheDocument();
  });

  it('reloads the list when the device was already signed out elsewhere', async () => {
    server.use(
      http.delete(`${MOCK_BASE_URL}/account/sessions/:id`, () => {
        setMockSessions([CURRENT]);
        return new HttpResponse(null, { status: 404 });
      }),
    );
    setMockSessions([CURRENT, PHONE]);
    const { user } = setup();

    await user.click(await screen.findByRole('button', { name: 'Sign out Safari on iOS' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sign out' }),
    );

    expect(await screen.findByText('No other devices are signed in.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('offers a retry when the list cannot be loaded', async () => {
    let fail = true;
    server.use(
      http.get(`${MOCK_BASE_URL}/account/sessions`, () =>
        fail ? new HttpResponse(null, { status: 500 }) : HttpResponse.json([CURRENT]),
      ),
    );
    const { user } = setup();

    expect(await screen.findByText(/We couldn't load your devices/)).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('No other devices are signed in.')).toBeInTheDocument();
  });
});
