import { describe, expect, it } from 'vitest';

import { describeDevice } from '../auth/describeDevice';

describe('describeDevice', () => {
  it.each([
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0',
      'Firefox on Windows',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Chrome on Windows',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0',
      'Edge on Windows',
    ],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
      'Safari on macOS',
    ],
    [
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
      'Chrome on Android',
    ],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0', 'Firefox on Linux'],
  ])('names the browser and system of %s', (userAgent, expected) => {
    expect(describeDevice(userAgent)).toBe(expected);
  });

  it('keeps the same label across browser updates', () => {
    expect(describeDevice('Mozilla/5.0 (Windows NT 10.0; rv:127.0) Firefox/127.0')).toBe(
      describeDevice('Mozilla/5.0 (Windows NT 10.0; rv:128.0) Firefox/128.0'),
    );
  });

  it('falls back to a generic label', () => {
    expect(describeDevice('curl/8.0')).toBe('Browser');
  });

  it('uses the current browser by default and fits the 100-character limit', () => {
    const label = describeDevice();

    expect(label.length).toBeGreaterThan(0);
    expect(label.length).toBeLessThanOrEqual(100);
  });
});
