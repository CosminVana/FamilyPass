import { useRef } from 'react';

import { CryptoError } from '~/crypto';
import {
  type ItemFormValues,
  type SaveFailure,
  type SaveResult,
  toPayload,
  valuesFromPayload,
} from '~/features/ItemForm';
import {
  decryptItems,
  encryptItemEdit,
  encryptNewItem,
  ItemTooLargeError,
} from '~/features/VaultData';
import {
  api,
  commandErrors,
  itemConflict,
  type ItemResponse,
  LOCKED_ERROR,
  useAppDispatch,
  useCreateItemMutation,
  useSetItemFavoriteMutation,
  useUpdateItemMutation,
  useVaultsQuery,
  type VaultResponse,
} from '~/store';

import { editBase } from './editBase';

const hasStatus = (error: unknown, status: number) =>
  !!error && typeof error === 'object' && 'status' in error && error.status === status;

const isFolderError = (error: unknown) =>
  Object.keys(commandErrors(error) ?? {}).some((key) => key.toLowerCase() === 'folderid');

function classify(error: unknown): SaveFailure {
  if (error instanceof ItemTooLargeError) return 'tooLarge';
  if (isFolderError(error)) return 'folder';
  if (error && typeof error === 'object' && 'error' in error && error.error === LOCKED_ERROR)
    return 'locked';
  if (hasStatus(error, 403) || hasStatus(error, 404)) return 'forbidden';
  return 'failed';
}

const isKeyVersionError = (error: unknown) =>
  Object.keys(commandErrors(error) ?? {}).some(
    (key) => key.toLowerCase() === 'itemkeyvaultkeyversion',
  );

export function useSaveItem() {
  const vaults = useVaultsQuery();
  const [createItemRequest] = useCreateItemMutation();
  const [updateItemRequest] = useUpdateItemMutation();
  const [setItemFavoriteRequest] = useSetItemFavoriteMutation();
  const dispatch = useAppDispatch();
  const base = useRef<ItemResponse>(undefined);

  const saved = async (item: ItemResponse, values: ItemFormValues): Promise<SaveResult> => {
    const to = `/items/${item.id}`;
    if (values.favorite === item.isFavorite) return { status: 'saved', to };
    try {
      await setItemFavoriteRequest({
        vaultId: item.vaultId,
        id: item.id,
        isFavorite: values.favorite,
      }).unwrap();
      dispatch(api.util.invalidateTags([{ type: 'Items', id: item.vaultId }]));
      return { status: 'saved', to };
    } catch {
      return { status: 'saved', to, notice: 'itemSavedFavoriteFailed' };
    }
  };

  const vaultFor = async (item: ItemResponse) => {
    const known = vaults.data?.find((vault) => vault.id === item.vaultId);
    if (!known || known.currentKeyVersion >= item.itemKeyVaultKeyVersion) return known;
    return (await vaults.refetch()).data?.find((vault) => vault.id === item.vaultId);
  };

  const conflictWith = async (theirs: ItemResponse): Promise<SaveResult> => {
    const vault = await vaultFor(theirs);
    const [decrypted] = vault ? await decryptItems(vault, [theirs]) : [];
    if (decrypted?.status !== 'ok') return { status: 'error', reason: 'failed' };

    base.current = theirs;
    return {
      status: 'conflict',
      theirs: valuesFromPayload(
        decrypted.payload,
        theirs.vaultId,
        theirs.folderId,
        theirs.isFavorite,
      ),
    };
  };

  const createItem = async (values: ItemFormValues): Promise<SaveResult> => {
    const send = (vault: VaultResponse) =>
      createItemRequest(
        encryptNewItem(vault, toPayload(values), values.folderId || null).request,
      ).unwrap();

    try {
      const vault = vaults.data?.find((candidate) => candidate.id === values.vaultId);
      if (!vault) return { status: 'error', reason: 'forbidden' };

      try {
        return await saved(await send(vault), values);
      } catch (error) {
        if (!isKeyVersionError(error)) throw error;
        const fresh = (await vaults.refetch()).data?.find(
          (candidate) => candidate.id === values.vaultId,
        );
        if (!fresh) throw error;
        return await saved(await send(fresh), values);
      }
    } catch (error) {
      return { status: 'error', reason: error instanceof CryptoError ? 'failed' : classify(error) };
    }
  };

  const editItem = async (source: ItemResponse, values: ItemFormValues): Promise<SaveResult> => {
    base.current ??= source;
    try {
      const vault = await vaultFor(base.current);
      if (!vault) return { status: 'error', reason: 'forbidden' };
      const onto = await editBase(vault, base.current, () =>
        dispatch(
          api.endpoints.item.initiate(
            { vaultId: source.vaultId, id: source.id },
            { subscribe: false, forceRefetch: true },
          ),
        ).unwrap(),
      );
      if (onto.status === 'changed') return await conflictWith(onto.item);
      base.current = onto.item;

      const updated = await updateItemRequest(
        encryptItemEdit(vault, base.current, toPayload(values), values.folderId || null),
      ).unwrap();
      base.current = updated;
      return await saved(updated, values);
    } catch (error) {
      const theirs = itemConflict(error);
      return theirs ? await conflictWith(theirs) : { status: 'error', reason: classify(error) };
    }
  };

  return { createItem, editItem };
}
