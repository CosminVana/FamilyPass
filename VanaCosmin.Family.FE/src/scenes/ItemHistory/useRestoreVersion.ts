import { useCallback } from 'react';

import { CryptoError } from '~/crypto';
import type { RestoreResult, Version } from '~/features/ItemHistory';
import { encryptItemEdit, ItemTooLargeError } from '~/features/VaultData';
import {
  type ItemResponse,
  LOCKED_ERROR,
  useUpdateItemMutation,
  type VaultResponse,
} from '~/store';

const hasStatus = (error: unknown, status: number) =>
  !!error && typeof error === 'object' && 'status' in error && error.status === status;

function classify(error: unknown): Exclude<RestoreResult, 'restored'> {
  if (error instanceof ItemTooLargeError) return 'tooLarge';
  if (error instanceof CryptoError) return 'failed';
  if (error && typeof error === 'object' && 'error' in error && error.error === LOCKED_ERROR)
    return 'locked';
  if (hasStatus(error, 409)) return 'conflict';
  if (hasStatus(error, 403) || hasStatus(error, 404)) return 'forbidden';
  return 'failed';
}

export function useRestoreVersion(
  vault: VaultResponse | undefined,
  current: ItemResponse | undefined,
) {
  const [updateItem] = useUpdateItemMutation();

  return useCallback(
    async (version: Version): Promise<RestoreResult> => {
      if (!vault || !current || !version.payload) return 'failed';
      try {
        await updateItem(encryptItemEdit(vault, current, version.payload)).unwrap();
        return 'restored';
      } catch (error) {
        return classify(error);
      }
    },
    [vault, current, updateItem],
  );
}
