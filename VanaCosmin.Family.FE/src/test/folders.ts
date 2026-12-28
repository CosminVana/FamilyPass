import { encryptFolderName } from '~/hooks/useFolders';
import type { FolderResponse, VaultResponse } from '~/store';

let rowVersion = 0;

export function serverFolder(
  vault: VaultResponse,
  id: string,
  name: string,
  parentFolderId: string | null = null,
): FolderResponse {
  rowVersion += 1;
  return {
    id,
    vaultId: vault.id,
    parentFolderId,
    ...encryptFolderName(vault, id, name),
    rowVersion: btoa(String(rowVersion).padStart(8, '0')),
  };
}
