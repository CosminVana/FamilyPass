import { toBase64 } from './codec';
import { keyRing } from './keyRing';
import { wipe } from './memory';

export const AUTH_KEY_HEADER = 'X-Auth-Key';

export function getAuthKeyHeader(): string {
  const authKey = keyRing.authKey();
  try {
    return toBase64(authKey);
  } finally {
    wipe(authKey);
  }
}
