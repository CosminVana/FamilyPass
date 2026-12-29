import { ensureVaultKey, isRollback, OtherVaultKeyError } from '~/hooks/useVaultSummaries';
import type { VaultResponse } from '~/store';

import { RotationStop } from './rotation';

export function openRememberedState(
  vault: VaultResponse,
  served: Pick<VaultResponse, 'rosterVersion' | 'currentKeyVersion'>,
) {
  if (isRollback(vault) || isRollback({ ...served, id: vault.id }))
    throw new RotationStop('outdated', '');
  try {
    ensureVaultKey(vault, served.currentKeyVersion);
  } catch (error) {
    if (error instanceof OtherVaultKeyError) throw new RotationStop('otherKey', '');
    throw error;
  }
}
