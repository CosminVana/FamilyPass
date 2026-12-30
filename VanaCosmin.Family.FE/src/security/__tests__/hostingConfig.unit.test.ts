import { describe, expect, it } from 'vitest';

import securityGuide from '../../../../VanaCosmin.Family/VanaCosmin.Family.Documentation/SECURITY-GUIDE.md?raw';
import npmrc from '../../../.npmrc?raw';
import { PRODUCTION_CSP, SECURITY_HEADERS } from '../csp';

const hostingFiles = import.meta.glob<string>(
  [
    '../../../../deploy/env1/cloudflare/_headers',
    '../../../../deploy/env1/cloudflare/wrangler.jsonc',
    '../../../../deploy/env1/app-settings.example.json',
  ],
  { query: '?raw', import: 'default', eager: true },
);
const hostingFile = (name: string) => hostingFiles[`../../../../deploy/env1/${name}`] ?? '';
const hasHostingConfig = Object.keys(hostingFiles).length > 0;

const headersOfEveryPage = (config: string) => {
  const block = /^\/\*\r?\n((?:[ \t]+\S.*\r?\n?)+)/m.exec(config)?.[1] ?? '';
  return new Map([...block.matchAll(/^\s+([\w-]+):\s*(.*?)\s*$/gm)].map((m) => [m[1], m[2]]));
};

describe('production config', () => {
  it('documents the CSP the app is built and tested against', () => {
    const documented = /Strict \*\*Content Security Policy\*\* \(`([^`]+)`\)/.exec(
      securityGuide,
    )?.[1];

    expect(documented).toBe(PRODUCTION_CSP);
  });

  it('keeps the npm supply-chain delay', () => {
    const days = Number(/^min-release-age=(\d+)/m.exec(npmrc)?.[1]);

    expect(days).toBeGreaterThanOrEqual(1);
  });
});

describe.runIf(hasHostingConfig)('hosting config', () => {
  const sent = headersOfEveryPage(hostingFile('cloudflare/_headers'));

  it('sends the CSP the app is built and tested against', () => {
    expect(sent.get('Content-Security-Policy')).toBe(PRODUCTION_CSP);
  });

  it('sends every other security header with the same value as the app and the API', () => {
    Object.entries(SECURITY_HEADERS).forEach(([name, value]) => expect(sent.get(name)).toBe(value));
    expect(sent.get('Strict-Transport-Security')).toMatch(/^max-age=31536000/);
  });

  it('serves the API on the same origin, with the refresh cookie on its path', () => {
    expect(hostingFile('cloudflare/wrangler.jsonc')).toContain('"run_worker_first": ["/api/*"]');
    expect(hostingFile('app-settings.example.json')).toMatch(
      /"JwtConfig__RefreshCookiePath",\s*"value": "\/api\/auth"/,
    );
  });
});
