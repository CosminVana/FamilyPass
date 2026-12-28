import { describe, expect, it } from 'vitest';

import indexHtml from '../../../index.html?raw';

const stylesAndScripts = import.meta.glob<string>('/src/**/*.{ts,tsx,css}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const EXTERNAL_URL = /(?:https?:)?\/\/(?!localhost[:/])[a-z0-9.-]+\.[a-z]{2,}/i;

describe('no third-party origins', () => {
  it('index.html loads nothing from another origin', () => {
    const urls = [...indexHtml.matchAll(/\b(?:src|href)\s*=\s*"([^"]+)"/g)].map((m) => m[1]);

    expect(urls.length).toBeGreaterThan(0);
    urls.forEach((url) => expect(url).not.toMatch(EXTERNAL_URL));
  });

  it('no stylesheet or script imports fonts or code from a CDN', () => {
    const offenders = Object.entries(stylesAndScripts)
      .filter(([path]) => !path.includes('/__tests__/') && !path.startsWith('/src/test/'))
      .filter(([, source]) => /@import\s+url\(|url\(\s*['"]?(?:https?:)?\/\//i.test(source))
      .map(([path]) => path);

    expect(offenders).toEqual([]);
  });
});
