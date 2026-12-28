import { describe, expect, it } from 'vitest';

import { findStorageUsages } from '../storageGuard';

const sources = import.meta.glob<string>('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('storage guard', () => {
  it('scans the source tree', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10);
  });

  it('finds no localStorage / sessionStorage / indexedDB usage in src/', () => {
    expect(findStorageUsages(sources)).toEqual([]);
  });

  it('detects usage, ignores comments, src/test/ and allow-listed files', () => {
    const fake = {
      '/src/features/Bad/component.tsx': 'window.localStorage.setItem("k", v);',
      '/src/features/AlsoBad/component.tsx': 'const db = indexedDB.open("x");',
      '/src/features/Commented/component.tsx': '// never use sessionStorage here\n/* indexedDB */',
      '/src/test/helpers.ts': 'sessionStorage.clear();',
      '/src/store/__tests__/session.test.ts': 'expect(localStorage.length).toBe(0);',
      '/src/store/legacy.ts': 'sessionStorage.getItem("t");',
    };

    expect(findStorageUsages(fake, { '/src/store/legacy.ts': 'reason' })).toEqual([
      '/src/features/Bad/component.tsx',
      '/src/features/AlsoBad/component.tsx',
    ]);
  });
});
