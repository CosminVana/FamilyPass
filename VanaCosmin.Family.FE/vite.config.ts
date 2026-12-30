/// <reference types="vitest" />

import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import fs from 'fs';
import { IncomingMessage, ServerResponse } from 'http';
import path from 'path';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

import { LICENSES_PATH, licensesPage, type PackageLicense } from './src/licenses/licensesPage';
import {
  developmentCsp,
  PRODUCTION_CSP,
  PRODUCTION_CSP_DIRECTIVES,
  SECURITY_HEADERS,
} from './src/security/csp';

const CSP_HARNESS_PATH = '/__csp-harness.html';
const harnessCsp = Object.entries(PRODUCTION_CSP_DIRECTIVES)
  .filter(([name]) => name !== 'frame-ancestors')
  .map(([name, values]) => `${name} ${values.join(' ')}`)
  .join('; ');
const cspHarnessHtml = `<!doctype html><html><head><meta charset="UTF-8"></head><body>
<script type="module" src="/src/test/cspHarness/harness.ts"></script></body></html>`;

const PACKAGE_LICENSES_FILE = 'package-licenses.json';
const NOTICE_FILES = ['NOTICE.md', 'NOTICE', 'THIRD_PARTY_LICENSES.md'];

const packageNotice = (name: string) => {
  const file = NOTICE_FILES.map((notice) =>
    path.resolve(__dirname, 'node_modules', name, notice),
  ).find((candidate) => fs.existsSync(candidate));
  return file && fs.readFileSync(file, 'utf8');
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const isVitest = !!process.env.VITEST;

  return {
    plugins: [
      react(),
      babel({ presets: [reactCompilerPreset()] }),
      isVitest && {
        name: 'csp-harness',
        configureServer(server) {
          server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
            const url = req.url ?? '';
            if (url === CSP_HARNESS_PATH || url.includes('worker_file')) {
              res.setHeader('Content-Security-Policy', harnessCsp);
            }
            if (url === CSP_HARNESS_PATH) {
              res.setHeader('Content-Type', 'text/html');
              res.end(cspHarnessHtml);
              return;
            }
            next();
          });
        },
      },
      {
        name: 'licenses-page',
        configureServer(server) {
          server.middlewares.use(LICENSES_PATH, (_req: IncomingMessage, res: ServerResponse) => {
            res.setHeader('Content-Type', 'text/plain');
            res.end('The build creates this page. Run "npm run build", then "npm run preview".');
          });
        },
        generateBundle: {
          order: 'post',
          handler(_options, bundle) {
            const licenses = bundle[PACKAGE_LICENSES_FILE];
            if (licenses?.type !== 'asset') this.error('The package licenses are missing.');
            const packages = JSON.parse(licenses.source.toString()) as PackageLicense[];
            delete bundle[PACKAGE_LICENSES_FILE];
            this.emitFile({
              type: 'asset',
              fileName: LICENSES_PATH.slice(1),
              source: licensesPage(
                packages.map((entry) => ({ ...entry, notice: packageNotice(entry.name) })),
              ),
            });
          },
        },
      },
      {
        name: 'msw-dev-worker',
        configureServer(server) {
          server.middlewares.use(
            '/mockServiceWorker.js',
            (_req: IncomingMessage, res: ServerResponse) => {
              const workerPath = path.resolve(
                __dirname,
                'node_modules/msw/lib/mockServiceWorker.js',
              );
              res.setHeader('Content-Type', 'application/javascript');
              fs.createReadStream(workerPath).pipe(res);
            },
          );
        },
      },
    ],
    resolve: {
      alias: [{ find: '~', replacement: path.resolve(__dirname, 'src') }],
    },
    server: {
      headers: isVitest ? {} : { 'Content-Security-Policy': developmentCsp(), ...SECURITY_HEADERS },
      proxy: {
        '/api': {
          target: env.VITE_API_PROXY_TARGET || 'https://localhost:7011',
          changeOrigin: true,
          secure: false,
          rewrite: (requestPath) => requestPath.replace(/^\/api/, ''),
          cookiePathRewrite: { '/auth': '/api/auth' },
        },
      },
    },
    preview: {
      headers: { 'Content-Security-Policy': PRODUCTION_CSP, ...SECURITY_HEADERS },
    },
    worker: {
      format: 'es' as const,
    },
    build: {
      assetsInlineLimit: 0,
      license: { fileName: PACKAGE_LICENSES_FILE },
    },
    test: {
      globals: true,
      projects: [
        {
          extends: true,
          test: {
            name: 'unit',
            environment: 'node',
            include: ['src/**/*.unit.test.ts'],
            setupFiles: './src/test/unitSetup.ts',
          },
        },
        {
          extends: true,
          test: {
            name: 'browser',
            include: ['src/**/*.test.{ts,tsx}'],
            exclude: ['src/**/*.unit.test.ts', '**/node_modules/**'],
            pool: 'forks',
            setupFiles: './src/test/setup.ts',
            browser: {
              enabled: true,
              headless: true,
              provider: playwright(),
              instances: [{ browser: 'chromium' }],
            },
          },
        },
      ],
      coverage: {
        provider: 'v8',
        reporter: ['text', 'html'],
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/test/**', 'src/**/__tests__/**', 'src/main.tsx', 'src/vite-env.d.ts'],
        thresholds: {
          'src/crypto/**': { lines: 70 },
          'src/features/**': { lines: 70 },
          'src/hooks/**': { lines: 70 },
        },
      },
    },
  };
});
