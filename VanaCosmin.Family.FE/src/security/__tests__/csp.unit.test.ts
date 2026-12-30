import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { developmentCsp, PRODUCTION_CSP } from '../csp';

describe('Content Security Policy', () => {
  it('zod runs without eval/new Function, so Trusted Types sees no violation', () => {
    expect(z.config().jitless).toBe(true);
  });

  it('matches the documented policy exactly in production', () => {
    expect(PRODUCTION_CSP).toBe(
      "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
        "object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; " +
        "require-trusted-types-for 'script'; trusted-types family-vault-worker-url",
    );
  });

  it('only relaxes inline scripts and the HMR websocket in development', () => {
    const dev = developmentCsp('localhost:5173');

    expect(dev).toContain("script-src 'self' 'wasm-unsafe-eval' 'unsafe-inline'");
    expect(dev).toContain("connect-src 'self' ws://localhost:5173");
    expect(dev).toContain("require-trusted-types-for 'script'");
    expect(dev).toContain('trusted-types family-vault-worker-url');
    expect(dev).toContain("frame-ancestors 'none'");
    expect(dev).not.toContain("'unsafe-eval'");
  });
});
