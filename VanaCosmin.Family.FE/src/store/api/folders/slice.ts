import type { ApiEndpointBuilder } from '../builder';

export type FolderResponse = {
  id: string;
  vaultId: string;
  parentFolderId: string | null;
  encryptedName: string;
  keyVersion: number;
  rowVersion: string;
};

export type AllFoldersArg = { vaultIds: string[] };

export type CreateFolderInput = {
  vaultId: string;
  id: string;
  parentFolderId: string | null;
  encryptedName: string;
  keyVersion: number;
};

export type UpdateFolderInput = {
  vaultId: string;
  id: string;
  parentFolderId: string | null;
  encryptedName: string;
  keyVersion: number;
  rowVersion: string;
};

export type FolderRef = { vaultId: string; id: string };

export const endpoints = (builder: ApiEndpointBuilder) => ({
  allFolders: builder.query<FolderResponse[], AllFoldersArg>({
    async queryFn({ vaultIds }, _api, _extraOptions, baseQuery) {
      const results = await Promise.all(
        vaultIds.map((vaultId) =>
          Promise.resolve(baseQuery({ url: `/vaults/${vaultId}/folders`, method: 'GET' })),
        ),
      );
      const failed = results.filter((result) => result.error);
      if (failed.length > 0 && failed.length === results.length) return { error: failed[0].error! };
      return {
        data: results.flatMap((result) => (result.data as FolderResponse[] | undefined) ?? []),
      };
    },
    providesTags: (_result, _error, { vaultIds }) =>
      vaultIds.map((id) => ({ type: 'Folders', id })),
  }),
  createFolder: builder.mutation<FolderResponse, CreateFolderInput>({
    query: ({ vaultId, ...body }) => ({ url: `/vaults/${vaultId}/folders`, method: 'POST', body }),
    invalidatesTags: (_result, _error, { vaultId }) => [{ type: 'Folders', id: vaultId }],
  }),
  updateFolder: builder.mutation<FolderResponse, UpdateFolderInput>({
    query: ({ vaultId, id, ...body }) => ({
      url: `/vaults/${vaultId}/folders/${id}`,
      method: 'PUT',
      body,
    }),
    invalidatesTags: (_result, _error, { vaultId }) => [{ type: 'Folders', id: vaultId }],
  }),
  deleteFolder: builder.mutation<void, FolderRef>({
    query: ({ vaultId, id }) => ({ url: `/vaults/${vaultId}/folders/${id}`, method: 'DELETE' }),
    invalidatesTags: (_result, _error, { vaultId }) => [
      { type: 'Folders', id: vaultId },
      { type: 'Items', id: vaultId },
    ],
  }),
});

export function folderConflict(error: unknown): FolderResponse | undefined {
  if (!error || typeof error !== 'object' || !('status' in error) || error.status !== 409) return;
  const data = 'data' in error ? error.data : undefined;
  if (!data || typeof data !== 'object' || !('result' in data)) return;
  const result = data.result;
  return result && typeof result === 'object' && 'rowVersion' in result
    ? (result as FolderResponse)
    : undefined;
}
