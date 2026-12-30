import { useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';

import { keyRing } from '~/crypto';
import {
  commandErrors,
  findVault,
  LOCKED_ERROR,
  useCreateFolderMutation,
  useDeleteFolderMutation,
  useUpdateFolderMutation,
  useVaultsQuery,
  type VaultResponse,
} from '~/store';

import { encryptFolderName, type Folder } from './common';

export type FolderActionResult =
  | 'done'
  | 'locked'
  | 'forbidden'
  | 'conflict'
  | 'invalid'
  | 'failed';

export interface FolderInput {
  name: string;
  parentFolderId: string | null;
}

const hasStatus = (error: unknown, status: number) =>
  !!error && typeof error === 'object' && 'status' in error && error.status === status;

const errorKeys = (error: unknown) =>
  Object.keys(commandErrors(error) ?? {}).map((key) => key.toLowerCase());

export function classifyFolderError(error: unknown): Exclude<FolderActionResult, 'done'> {
  if (error && typeof error === 'object' && 'error' in error && error.error === LOCKED_ERROR)
    return 'locked';
  if (hasStatus(error, 403) || hasStatus(error, 404)) return 'forbidden';
  if (hasStatus(error, 409)) return 'conflict';
  if (errorKeys(error).includes('parentfolderid')) return 'invalid';
  return 'failed';
}

const isKeyVersionError = (error: unknown) => errorKeys(error).includes('keyversion');

export function useFolderActions() {
  const vaults = useVaultsQuery();
  const [createFolder] = useCreateFolderMutation();
  const [updateFolder] = useUpdateFolderMutation();
  const [deleteFolder] = useDeleteFolderMutation();
  const { data, refetch } = vaults;

  const withVault = useCallback(
    async (vaultId: string, send: (vault: VaultResponse) => Promise<unknown>) => {
      try {
        const vault = await findVault({ data, refetch }, vaultId);
        if (!vault) return 'forbidden';
        try {
          await send(vault);
        } catch (error) {
          if (!isKeyVersionError(error)) throw error;
          const fresh = (await refetch()).data?.find((candidate) => candidate.id === vaultId);
          if (!fresh) throw error;
          await send(fresh);
        }
        return 'done';
      } catch (error) {
        if (!keyRing.isUnlocked()) return 'locked';
        return classifyFolderError(error);
      }
    },
    [data, refetch],
  );

  const create = useCallback(
    (vaultId: string, input: FolderInput): Promise<FolderActionResult> =>
      withVault(vaultId, (vault) => {
        const id = uuidv4();
        return createFolder({
          vaultId,
          id,
          parentFolderId: input.parentFolderId,
          ...encryptFolderName(vault, id, input.name),
        }).unwrap();
      }),
    [withVault, createFolder],
  );

  const update = useCallback(
    (folder: Folder, input: FolderInput): Promise<FolderActionResult> =>
      withVault(folder.vaultId, (vault) =>
        updateFolder({
          vaultId: folder.vaultId,
          id: folder.id,
          parentFolderId: input.parentFolderId,
          rowVersion: folder.source.rowVersion,
          ...encryptFolderName(vault, folder.id, input.name),
        }).unwrap(),
      ),
    [withVault, updateFolder],
  );

  const remove = useCallback(
    async (folder: Folder): Promise<FolderActionResult> => {
      try {
        await deleteFolder({ vaultId: folder.vaultId, id: folder.id }).unwrap();
        return 'done';
      } catch (error) {
        return classifyFolderError(error);
      }
    },
    [deleteFolder],
  );

  return { create, update, remove };
}
