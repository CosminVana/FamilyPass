import { describe, expect, it } from 'vitest';

import { findCryptoViolations } from '../cryptoGuard';

const sources = import.meta.glob<string>('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('crypto guard', () => {
  it('finds no libsodium import or openVaultKey outside src/crypto/ and no Math.random in src/', () => {
    expect(findCryptoViolations(sources)).toEqual([]);
  });

  it('detects violations and ignores comments, src/crypto/ and tests', () => {
    const fake = {
      '/src/features/Bad/a.ts': "import sodium from 'libsodium-wrappers-sumo';",
      '/src/features/Bad/b.ts': 'const x = Math.random();',
      '/src/features/Bad/d.ts': "import { openVaultKey as open } from '~/crypto';",
      '/src/features/Ok/c.ts': '// Math.random is banned\n/* from "libsodium-wrappers-sumo" */',
      '/src/crypto/ok.ts': "import sodium from 'libsodium-wrappers-sumo';",
      '/src/crypto/keyRing.ts': "import { openVaultKey } from './seal';",
      '/src/test/crypto.ts': "import sodium from 'libsodium-wrappers-sumo';",
      '/src/features/X/__tests__/x.test.ts': "import s from 'libsodium-wrappers-sumo';",
    };
    expect(findCryptoViolations(fake)).toEqual([
      '/src/features/Bad/a.ts: libsodium import outside src/crypto/',
      '/src/features/Bad/b.ts: Math.random',
      '/src/features/Bad/d.ts: openVaultKey outside src/crypto/',
    ]);
  });
});
