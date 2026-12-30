import { describe, expect, it } from 'vitest';

import { joinUrl } from '../auth/refresh';

describe('joinUrl', () => {
  it.each([
    ['/api', 'auth/refresh', '/api/auth/refresh'],
    ['/api/', '/auth/refresh', '/api/auth/refresh'],
    ['https://example.com/api//', '//auth/refresh', 'https://example.com/api/auth/refresh'],
    ['', 'auth/refresh', '/auth/refresh'],
    ['/', 'auth/refresh', '/auth/refresh'],
  ])('joins "%s" and "%s" with one slash', (base, path, expected) => {
    expect(joinUrl(base, path)).toBe(expected);
  });
});
