import { randomBytes } from 'node:crypto';
import path from 'node:path';

export const E2E_ROOT = path.resolve(import.meta.dirname, '..');
export const REPO_ROOT = path.resolve(E2E_ROOT, '..');

if (!process.env.E2E_RUN_ID) {
  process.env.E2E_RUN_ID = `${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`;
}

export const RUN_ID = process.env.E2E_RUN_ID;
export const API_PORT = Number(process.env.E2E_API_PORT ?? 7111);
export const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5174);
export const API_URL = `https://localhost:${API_PORT}`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;

export const SQL_SERVER = process.env.E2E_SQL_SERVER ?? 'localhost';
export const DATABASE = `VanaCosmin.Family-E2E-${RUN_ID}`;
export const CONNECTION_STRING =
  `Server=${SQL_SERVER};Database=${DATABASE};Integrated Security=True;MultipleActiveResultSets=true;` +
  'TrustServerCertificate=True;Application Name=FamilyVaultE2E;';

export const RUN_DIR = path.join(E2E_ROOT, '.e2e', RUN_ID);
export const EMAIL_DIR = path.join(RUN_DIR, 'emails');
export const API_LOG = path.join(RUN_DIR, 'api.log');
export const SECRETS_FILE = path.join(RUN_DIR, 'secrets.json');
export const ACCOUNTS_FILE = path.join(RUN_DIR, 'accounts.json');

export function apiEnvironment(): Record<string, string> {
  return {
    ASPNETCORE_ENVIRONMENT: 'Development',
    ASPNETCORE_URLS: API_URL,
    ConnectionStrings__ApplicationDbContext: CONNECTION_STRING,
    JwtConfig__Secret: process.env.E2E_JWT_SECRET ?? randomBytes(48).toString('base64'),
    ServerKeyConfig__Key: process.env.E2E_SERVER_KEY ?? randomBytes(32).toString('base64'),
    ServerKeyConfig__KeyVaultUri: '',
    EmailConfig__DeliveryMethod: 'PickupDirectory',
    EmailConfig__PickupDirectory: EMAIL_DIR,
    EmailConfig__SenderAddress: 'no-reply@family-vault.e2e',
    EmailConfig__UserName: '',
    FrontendConfig__BaseUrl: WEB_URL,
    CorsConfig__AllowedOrigins__0: WEB_URL,
    PasswordHashingConfig__MemoryKiB: '19456',
    PasswordHashingConfig__Iterations: '2',
    BreachedPasswordConfig__Enabled: 'false',
    RegistrationConfig__AutoConfirmEmail: 'false',
    RateLimitConfig__AuthPerIpPerMinute: '1000',
    RateLimitConfig__AuthPerEmailPerMinute: '100',
    RateLimitConfig__LookupPerUserPerMinute: '1000',
    RateLimitConfig__DefaultPerUserPerMinute: '100000',
    RateLimitConfig__ConfirmationResendSeconds: '1',
    EmailLimitsConfig__DailyLimit: '100000',
    LoggingConfig__WriteToDatabase: 'true',
    DatabaseConfig__EnableSensitiveDataLogging: 'false',
  };
}
