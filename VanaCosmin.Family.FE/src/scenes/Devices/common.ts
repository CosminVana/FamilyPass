import type { TFunction } from 'i18next';

import { getDateLocalization } from '~/localization';
import type { SessionResponse } from '~/store';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const deviceTitle = (session: SessionResponse, t: TFunction): string => {
  if (session.deviceName?.trim()) return session.deviceName.trim();
  if (session.browser && session.operatingSystem) {
    return t('deviceBrowserOn', { browser: session.browser, system: session.operatingSystem });
  }
  return session.browser ?? t('deviceUnknown');
};

export type DeviceKind = 'android' | 'iphone' | 'computer';

export const deviceKind = (session: SessionResponse): DeviceKind => {
  switch (session.operatingSystem) {
    case 'Android':
      return 'android';
    case 'iOS':
      return 'iphone';
    default:
      return 'computer';
  }
};

export const formatDateTime = (iso: string): string =>
  new Date(iso).toLocaleString(getDateLocalization('en'), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export const formatLastActive = (iso: string, t: TFunction, now: number = Date.now()): string => {
  const elapsed = Math.max(0, now - new Date(iso).getTime());
  if (elapsed < MINUTE) return t('deviceJustNow');
  if (elapsed < HOUR) return t('deviceMinutesAgo', { count: Math.floor(elapsed / MINUTE) });
  if (elapsed < DAY) return t('deviceHoursAgo', { count: Math.floor(elapsed / HOUR) });
  return formatDateTime(iso);
};
