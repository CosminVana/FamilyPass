import { describe, expect, it } from 'vitest';

import { safeWebAddress } from '../common';

describe('safeWebAddress', () => {
  it.each([
    ['https://example.com/login', 'https://example.com/login'],
    ['http://example.com', 'http://example.com/'],
    ['homebank.ing.ro', 'https://homebank.ing.ro/'],
    ['  example.com  ', 'https://example.com/'],
    ['localhost:8080', 'https://localhost:8080/'],
  ])('links %s', (value, href) => {
    expect(safeWebAddress(value)).toBe(href);
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://example.com',
    'file:///etc/passwd',
    'not a url',
    '',
  ])('does not link %s', (value) => {
    expect(safeWebAddress(value)).toBeUndefined();
  });
});
