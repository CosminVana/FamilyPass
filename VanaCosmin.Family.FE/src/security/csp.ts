import { WORKER_URL_POLICY_NAME } from './workerUrlPolicy';

export const PRODUCTION_CSP_DIRECTIVES = {
  'default-src': ["'self'"],
  'script-src': ["'self'", "'wasm-unsafe-eval'"],
  'style-src': ["'self'", "'unsafe-inline'"],
  'object-src': ["'none'"],
  'frame-ancestors': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'self'"],
  'require-trusted-types-for': ["'script'"],
  'trusted-types': [WORKER_URL_POLICY_NAME],
} as const satisfies Record<string, readonly string[]>;

type Directives = Record<string, readonly string[]>;

const serialize = (directives: Directives) =>
  Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');

export const PRODUCTION_CSP = serialize(PRODUCTION_CSP_DIRECTIVES);

export const developmentCsp = (hmrHost = 'localhost:*') =>
  serialize({
    ...PRODUCTION_CSP_DIRECTIVES,
    'script-src': [...PRODUCTION_CSP_DIRECTIVES['script-src'], "'unsafe-inline'"],
    'connect-src': ["'self'", `ws://${hmrHost}`],
  });

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
} as const;
