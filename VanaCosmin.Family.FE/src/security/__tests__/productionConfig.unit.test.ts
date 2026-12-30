import { describe, expect, it } from 'vitest';

import securityGuide from '../../../../VanaCosmin.Family/VanaCosmin.Family.Documentation/SECURITY-GUIDE.md?raw';
import npmrc from '../../../.npmrc?raw';
import { PRODUCTION_CSP } from '../csp';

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
