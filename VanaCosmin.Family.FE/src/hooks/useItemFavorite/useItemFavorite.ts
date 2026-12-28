import { useCallback } from 'react';

import {
  type AllItemsArg,
  api,
  type ItemRef,
  type ItemsArg,
  LOCKED_ERROR,
  type ThunkResult,
  useAppDispatch,
  useSetItemFavoriteMutation,
} from '~/store';

export type FavoriteResult = 'done' | 'locked' | 'forbidden' | 'failed';

const hasStatus = (error: unknown, status: number) =>
  !!error && typeof error === 'object' && 'status' in error && error.status === status;

export function classifyFavoriteError(error: unknown): Exclude<FavoriteResult, 'done'> {
  if (error && typeof error === 'object' && 'error' in error && error.error === LOCKED_ERROR)
    return 'locked';
  if (hasStatus(error, 403) || hasStatus(error, 404)) return 'forbidden';
  return 'failed';
}

type Undo = { undo: () => void };

const patchCachedItems =
  (ref: ItemRef, isFavorite: boolean): ThunkResult<Undo[]> =>
  (dispatch, getState) =>
    api.util
      .selectInvalidatedBy(getState(), [{ type: 'Items', id: ref.vaultId }])
      .flatMap(({ endpointName, originalArgs }): Undo[] => {
        switch (endpointName) {
          case 'allItems':
            return [
              dispatch(
                api.util.updateQueryData('allItems', originalArgs as AllItemsArg, (draft) => {
                  for (const item of draft.items)
                    if (item.id === ref.id) item.isFavorite = isFavorite;
                }),
              ),
            ];
          case 'items':
            return [
              dispatch(
                api.util.updateQueryData('items', originalArgs as ItemsArg, (draft) => {
                  for (const item of draft) if (item.id === ref.id) item.isFavorite = isFavorite;
                }),
              ),
            ];
          case 'item':
            return [
              dispatch(
                api.util.updateQueryData('item', originalArgs as ItemRef, (draft) => {
                  if (draft.id === ref.id) draft.isFavorite = isFavorite;
                }),
              ),
            ];
          default:
            return [];
        }
      });

export function useItemFavorite() {
  const dispatch = useAppDispatch();
  const [setItemFavorite] = useSetItemFavoriteMutation();

  const setFavorite = useCallback(
    async (ref: ItemRef, isFavorite: boolean): Promise<FavoriteResult> => {
      const patches = dispatch(patchCachedItems(ref, isFavorite));
      try {
        await setItemFavorite({ vaultId: ref.vaultId, id: ref.id, isFavorite }).unwrap();
        return 'done';
      } catch (error) {
        patches.forEach((patch) => patch.undo());
        return classifyFavoriteError(error);
      }
    },
    [dispatch, setItemFavorite],
  );

  return { setFavorite };
}
