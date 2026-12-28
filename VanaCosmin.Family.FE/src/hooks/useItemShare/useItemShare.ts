import { useCallback } from 'react';

import { keyRing } from '~/crypto';
import {
  encryptItemMove,
  encryptNewItem,
  ItemTooLargeError,
  type VaultItem,
} from '~/features/VaultData';
import {
  LOCKED_ERROR,
  useCreateItemMutation,
  useMoveItemMutation,
  type VaultResponse,
} from '~/store';

export type ShareResult =
  | 'done'
  | 'locked'
  | 'forbidden'
  | 'conflict'
  | 'tooLarge'
  | 'invalid'
  | 'failed';

const statusOf = (error: unknown) =>
  error && typeof error === 'object' && 'status' in error ? error.status : undefined;

function classify(error: unknown): Exclude<ShareResult, 'done'> {
  if (error instanceof ItemTooLargeError) return 'tooLarge';
  if (!keyRing.isUnlocked()) return 'locked';
  if (error && typeof error === 'object' && 'error' in error && error.error === LOCKED_ERROR)
    return 'locked';
  const status = statusOf(error);
  if (status === 403 || status === 404) return 'forbidden';
  if (status === 409) return 'conflict';
  if (status === 400) return 'invalid';
  return 'failed';
}

export function useItemShare() {
  const [moveItem] = useMoveItemMutation();
  const [createItem] = useCreateItemMutation();

  const move = useCallback(
    async (
      item: VaultItem,
      target: VaultResponse,
      folderId: string | null = null,
    ): Promise<ShareResult> => {
      try {
        await moveItem(encryptItemMove(item.source, item.payload, target, folderId)).unwrap();
        return 'done';
      } catch (error) {
        return classify(error);
      }
    },
    [moveItem],
  );

  const copy = useCallback(
    async (
      item: VaultItem,
      target: VaultResponse,
      folderId: string | null = null,
    ): Promise<{ result: 'done'; id: string } | { result: Exclude<ShareResult, 'done'> }> => {
      try {
        const encrypted = encryptNewItem(target, item.payload, folderId);
        await createItem(encrypted.request).unwrap();
        return { result: 'done', id: encrypted.id };
      } catch (error) {
        return { result: classify(error) };
      }
    },
    [createItem],
  );

  return { move, copy };
}
