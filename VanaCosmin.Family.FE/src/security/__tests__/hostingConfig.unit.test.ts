import { describe, expect, it } from 'vitest';

import securityGuide from '../../../../VanaCosmin.Family/VanaCosmin.Family.Documentation/SECURITY-GUIDE.md?raw';
import npmrc from '../../../.npmrc?raw';
import { PRODUCTION_CSP, SECURITY_HEADERS } from '../csp';

const nginxFiles = import.meta.glob<string>('../../../../deploy/nginx/*.conf', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const nginxSite = nginxFiles['../../../../deploy/nginx/family-vault.conf'] ?? '';
const nginxHeaders = nginxFiles['../../../../deploy/nginx/family-vault-headers.conf'] ?? '';
const hasNginxConfig = Object.keys(nginxFiles).length > 0;

const headers = (config: string) =>
  new Map(
    [...config.matchAll(/^\s*add_header\s+([\w-]+)\s+"([^"]*)"\s+always;/gm)].map((m) => [
      m[1],
      m[2],
    ]),
  );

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

describe.runIf(hasNginxConfig)('nginx hosting config', () => {
  const sent = headers(nginxHeaders);

  it('sends the CSP the app is built and tested against', () => {
    expect(sent.get('Content-Security-Policy')).toBe(PRODUCTION_CSP);
  });

  it('sends every other security header with the same value as the app and the API', () => {
    Object.entries(SECURITY_HEADERS).forEach(([name, value]) => expect(sent.get(name)).toBe(value));
    expect(sent.get('Strict-Transport-Security')).toMatch(/^max-age=31536000/);
  });

  it('includes the headers in every location that serves the app, and serves the API on the same origin', () => {
    const appLocations = [...nginxSite.matchAll(/location\s+(\/\S*)\s*\{([^}]*)\}/g)].filter(
      ([, path]) => !path.startsWith('/api/'),
    );

    expect(appLocations.length).toBeGreaterThan(0);
    appLocations.forEach(([, , body]) => expect(body).toContain('family-vault-headers.conf'));
    expect(nginxSite).toMatch(/location \/api\/ \{[^}]*proxy_cookie_path \/auth \/api\/auth;/);
    expect(nginxSite).toMatch(/return 301 https:/);
  });
});
