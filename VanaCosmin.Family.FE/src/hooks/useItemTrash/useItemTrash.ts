import { useCallback } from 'react';

import {
  type ItemRef,
  LOCKED_ERROR,
  useEmptyTrashMutation,
  usePurgeItemMutation,
  useRestoreItemMutation,
  useTrashItemMutation,
} from '~/store';

export type TrashResult = 'done' | 'locked' | 'forbidden' | 'failed';

const hasStatus = (error: unknown, status: number) =>
  !!error && typeof error === 'object' && 'status' in error && error.status === status;

export function classifyTrashError(error: unknown): Exclude<TrashResult, 'done'> {
  if (error && typeof error === 'object' && 'error' in error && error.error === LOCKED_ERROR)
    return 'locked';
  if (hasStatus(error, 403) || hasStatus(error, 404)) return 'forbidden';
  return 'failed';
}

export function useItemTrash() {
  const [trashItem] = useTrashItemMutation();
  const [restoreItem] = useRestoreItemMutation();
  const [purgeItem] = usePurgeItemMutation();
  const [emptyVaultTrash] = useEmptyTrashMutation();

  const run = useCallback(
    async (action: () => { unwrap: () => Promise<unknown> }): Promise<TrashResult> => {
      try {
        await action().unwrap();
        return 'done';
      } catch (error) {
        return classifyTrashError(error);
      }
    },
    [],
  );

  return {
    trash: useCallback((item: ItemRef) => run(() => trashItem(item)), [run, trashItem]),
    restore: useCallback((item: ItemRef) => run(() => restoreItem(item)), [run, restoreItem]),
    purge: useCallback((item: ItemRef) => run(() => purgeItem(item)), [run, purgeItem]),
    emptyTrash: useCallback(
      (vaultId: string) => run(() => emptyVaultTrash(vaultId)),
      [run, emptyVaultTrash],
    ),
  };
}
