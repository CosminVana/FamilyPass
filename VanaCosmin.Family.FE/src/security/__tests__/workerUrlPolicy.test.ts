import { describe, expect, it } from 'vitest';

import { assertSameOriginScriptUrl, trustedWorkerUrl } from '../trustedTypes';

type TrustedTypesGlobal = { trustedTypes: { isScriptURL(value: unknown): boolean } };

describe('Trusted Types worker URL policy', () => {
  it('turns a same-origin URL into a TrustedScriptURL', () => {
    const url = trustedWorkerUrl('/assets/kdf.worker-abc.js');

    expect((globalThis as unknown as TrustedTypesGlobal).trustedTypes.isScriptURL(url)).toBe(true);
    expect(String(url)).toBe(`${location.origin}/assets/kdf.worker-abc.js`);
  });

  it.each([
    'https://cdn.example/worker.js',
    '//cdn.example/worker.js',
    'data:text/javascript,postMessage(1)',
    'blob:https://cdn.example/1234',
    `blob:${location.origin}/1234`,
  ])('refuses %s', (url) => {
    expect(() => assertSameOriginScriptUrl(url)).toThrow(TypeError);
    expect(() => trustedWorkerUrl(url)).toThrow(TypeError);
  });
});
