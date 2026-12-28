import { describe, expect, it } from 'vitest';

import { i18next } from '~/localization';
import type { SessionResponse } from '~/store';

import { deviceKind, deviceTitle, formatLastActive } from '../common';

const t = i18next.t.bind(i18next);

const session = (overrides: Partial<SessionResponse>): SessionResponse => ({
  id: 'id',
  deviceName: null,
  browser: null,
  operatingSystem: null,
  createdAt: '2026-12-01T00:00:00Z',
  lastUsedAt: '2026-12-01T00:00:00Z',
  isCurrent: false,
  isNewDevice: false,
  ...overrides,
});

describe('device helpers', () => {
  it('prefers the device name, then browser and system, then the browser alone', () => {
    expect(deviceTitle(session({ deviceName: ' My laptop ', browser: 'Chrome' }), t)).toBe(
      'My laptop',
    );
    expect(deviceTitle(session({ browser: 'Firefox', operatingSystem: 'Linux' }), t)).toBe(
      'Firefox on Linux',
    );
    expect(deviceTitle(session({ browser: 'Browser' }), t)).toBe('Browser');
    expect(deviceTitle(session({}), t)).toBe('Unknown device');
  });

  it('picks a phone icon for Android and iOS and a computer otherwise', () => {
    expect(deviceKind(session({ operatingSystem: 'Android' }))).toBe('android');
    expect(deviceKind(session({ operatingSystem: 'iOS' }))).toBe('iphone');
    expect(deviceKind(session({ operatingSystem: 'macOS' }))).toBe('computer');
    expect(deviceKind(session({}))).toBe('computer');
  });

  it('describes recent activity relatively and older activity by date', () => {
    const now = Date.parse('2026-12-15T12:00:00Z');

    expect(formatLastActive('2026-12-15T11:59:30Z', t, now)).toBe('just now');
    expect(formatLastActive('2026-12-15T11:59:00Z', t, now)).toBe('1 minute ago');
    expect(formatLastActive('2026-12-15T11:15:00Z', t, now)).toBe('45 minutes ago');
    expect(formatLastActive('2026-12-15T09:00:00Z', t, now)).toBe('3 hours ago');
    expect(formatLastActive('2026-12-13T03:12:00Z', t, now)).toMatch(/^13 Dec 2026/);
  });
});
