import fs from 'node:fs';
import path from 'node:path';

import sodium from 'libsodium-wrappers-sumo';
import { chromium } from 'playwright';
import { preview } from 'vite';

const root = path.resolve(import.meta.dirname, '..');
const workerFile = fs
  .readdirSync(path.join(root, 'dist', 'assets'))
  .find((name) => /^kdf\.worker-[\w-]+\.js$/.test(name));
if (!workerFile) {
  console.error(
    'verify-production-csp: no kdf.worker chunk in dist/assets, run npm run build first.',
  );
  process.exit(1);
}

const PASSWORD = 'correct horse battery staple';
const SALT = Array.from({ length: 16 }, (_, i) => i);
const OPS_LIMIT = 2;
const MEM_LIMIT = 19 * 1024 * 1024;

await sodium.ready;
const expectedKey = sodium.to_hex(
  sodium.crypto_pwhash(
    32,
    sodium.from_string(PASSWORD),
    Uint8Array.from(SALT),
    OPS_LIMIT,
    MEM_LIMIT,
    sodium.crypto_pwhash_ALG_ARGON2ID13,
  ),
);

const server = await preview({
  root,
  logLevel: 'silent',
  preview: { port: 0, strictPort: false, open: false },
});
const baseUrl = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const failures = [];

try {
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) =>
      window.__cspViolations.push(`${event.violatedDirective}: ${event.blockedURI}`),
    );
  });

  const response = await page.goto(baseUrl);
  const csp = response.headers()['content-security-policy'] ?? '';
  for (const required of [
    "require-trusted-types-for 'script'",
    'trusted-types family-vault-worker-url',
    "'wasm-unsafe-eval'",
    "default-src 'self'",
  ]) {
    if (!csp.includes(required)) failures.push(`CSP header lacks ${required}: ${csp}`);
  }
  if (csp.includes("'unsafe-eval'") || /script-src[^;]*'unsafe-inline'/.test(csp)) {
    failures.push(`CSP header is weaker than production: ${csp}`);
  }

  await page.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 15_000 });
  if (await page.getByText("Family Vault can't start").count()) {
    failures.push(
      'the app showed the start-up error page: libsodium did not initialize under the CSP',
    );
  }

  const derived = await page.evaluate(
    async ({ workerUrl, password, salt, opsLimit, memLimit }) => {
      const policy = window.trustedTypes.createPolicy('family-vault-worker-url', {
        createScriptURL: (url) => url,
      });
      const worker = new Worker(policy.createScriptURL(workerUrl), { type: 'module' });
      return await new Promise((resolve) => {
        worker.onmessage = (event) => {
          worker.terminate();
          const key = event.data.key;
          resolve(
            key
              ? Array.from(key, (b) => b.toString(16).padStart(2, '0')).join('')
              : `error: ${event.data.error}`,
          );
        };
        worker.onerror = (event) => resolve(`worker error: ${event.message}`);
        worker.postMessage({
          password: new TextEncoder().encode(password),
          salt: Uint8Array.from(salt),
          opsLimit,
          memLimit,
        });
      });
    },
    {
      workerUrl: `/assets/${workerFile}`,
      password: PASSWORD,
      salt: SALT,
      opsLimit: OPS_LIMIT,
      memLimit: MEM_LIMIT,
    },
  );
  if (derived !== expectedKey)
    failures.push(`the built KDF worker returned ${derived}, expected ${expectedKey}`);

  const violations = await page.evaluate(() => window.__cspViolations);
  if (violations.length) failures.push(`CSP violations: ${violations.join(', ')}`);
  const cspErrors = consoleErrors.filter((text) =>
    /Content Security Policy|Trusted Type/i.test(text),
  );
  if (cspErrors.length) failures.push(`CSP console errors: ${cspErrors.join(' | ')}`);
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}

if (failures.length) {
  console.error(`verify-production-csp failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(
  `verify-production-csp: OK (${workerFile} derived the expected key under the production CSP)`,
);
