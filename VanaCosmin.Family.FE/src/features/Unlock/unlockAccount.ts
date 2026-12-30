import { isPasswordReuse } from '~/security/passwordReuse';
import {
  forgetLoginPassword,
  getLoginPassword,
  holdPendingUnlock,
} from '~/security/sessionSecrets';
import type { AccountKeysResponse, VaultResponse } from '~/store';

import { prepareUnlock, UnlockError } from './prepareUnlock';

export type UnlockOutcome =
  | { status: 'unlocked' }
  | { status: 'passwordReuse' }
  | { status: 'wrongPassword' }
  | { status: 'refused'; reason: 'kdfOutOfRange' | 'integrity' | 'personalVaultMissing' }
  | { status: 'failed' };

export async function unlockAccount(
  masterPassword: string,
  keys: AccountKeysResponse,
  vaults: VaultResponse[],
  isStillSignedIn: () => boolean,
): Promise<UnlockOutcome> {
  try {
    const prepared = await prepareUnlock(masterPassword, keys, vaults);
    if (!isStillSignedIn()) {
      prepared.discard();
      return { status: 'failed' };
    }

    const loginPassword = getLoginPassword();
    if (loginPassword && isPasswordReuse(masterPassword, loginPassword)) {
      holdPendingUnlock({
        ...prepared,
        conflictsWith: (candidate) => isPasswordReuse(masterPassword, candidate),
      });
      return { status: 'passwordReuse' };
    }

    forgetLoginPassword();
    prepared.commit();
    return { status: 'unlocked' };
  } catch (error) {
    if (!(error instanceof UnlockError)) return { status: 'failed' };
    return error.reason === 'wrongPassword'
      ? { status: 'wrongPassword' }
      : { status: 'refused', reason: error.reason };
  }
}
