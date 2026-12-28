import type { PinnedContact } from '~/crypto';
import { api, type ThunkResult, type UserPublicKeysResponse } from '~/store';

import { compareWithPin, PersonKeysError, verifyPersonKeys } from './resolvePerson';

export type PinCheck = 'match' | 'changed' | 'gone' | 'unavailable';

export function pinCheck(
  pin: PinnedContact,
  userId: string,
  response: UserPublicKeysResponse,
): PinCheck {
  try {
    const keys = verifyPersonKeys(response, { userId });
    return compareWithPin(pin, keys.fingerprint) === 'changed' ? 'changed' : 'match';
  } catch (error) {
    if (error instanceof PersonKeysError) return 'changed';
    throw error;
  }
}

const statusOf = (error: unknown) =>
  error && typeof error === 'object' && 'status' in error ? error.status : undefined;

export const checkPins =
  (pins: ReadonlyMap<string, PinnedContact>): ThunkResult<Promise<Map<string, PinCheck>>> =>
  async (dispatch) => {
    const checks = new Map<string, PinCheck>();
    for (const [userId, pin] of pins) {
      try {
        const response = await dispatch(
          api.endpoints.userKeys.initiate(userId, { subscribe: false, forceRefetch: true }),
        ).unwrap();
        checks.set(userId, pinCheck(pin, userId, response));
      } catch (error) {
        checks.set(userId, statusOf(error) === 404 ? 'gone' : 'unavailable');
      }
    }
    return checks;
  };
