import type { ApiEndpointBuilder } from '../builder';

export type ItemResponse = {
  id: string;
  vaultId: string;
  folderId: string | null;
  encryptedItemKey: string;
  itemKeyVaultKeyVersion: number;
  encryptedPayload: string;
  revision: number;
  updatedAt: string;
  updatedByUserId: string;
  deletedAt: string | null;
  deletedByUserId: string | null;
  purgeAt: string | null;
  rowVersion: string;
  isFavorite: boolean;
};

export type ItemsArg = {
  vaultId: string;
  deleted?: boolean;
};

export type CreateItemInput = {
  vaultId: string;
  id: string;
  folderId: string | null;
  encryptedItemKey: string;
  itemKeyVaultKeyVersion: number;
  encryptedPayload: string;
};

export type UpdateItemInput = {
  vaultId: string;
  id: string;
  folderId: string | null;
  encryptedPayload: string;
  revision: number;
  rowVersion: string;
};

export type MoveItemInput = {
  id: string;
  sourceVaultId: string;
  targetVaultId: string;
  folderId: string | null;
  revision: number;
  encryptedItemKey: string;
  itemKeyVaultKeyVersion: number;
  encryptedPayload: string;
};

export type ItemRevisionResponse = {
  revision: number;
  encryptedPayload: string;
  createdByUserId: string;
  createdAt: string;
};

export type ItemRevisionsArg = { vaultId: string; id: string };

export type ItemRef = { vaultId: string; id: string };

export type SetItemFavoriteInput = ItemRef & { isFavorite: boolean };

export type AllItemsArg = { vaultIds: string[]; deleted?: boolean };

export type AllItemsResponse = {
  items: ItemResponse[];
  failedVaultIds: string[];
};

export const endpoints = (builder: ApiEndpointBuilder) => ({
  allItems: builder.query<AllItemsResponse, AllItemsArg>({
    async queryFn({ vaultIds, deleted = false }, _api, _extraOptions, baseQuery) {
      const results = await Promise.all(
        vaultIds.map(async (vaultId) => ({
          vaultId,
          result: await baseQuery({
            url: `/vaults/${vaultId}/items`,
            method: 'GET',
            params: deleted ? { deleted: true } : undefined,
          }),
        })),
      );

      const failed = results.filter(({ result }) => result.error);
      if (failed.length > 0 && failed.length === results.length)
        return { error: failed[0].result.error! };

      return {
        data: {
          items: results.flatMap(({ result }) => (result.data as ItemResponse[] | undefined) ?? []),
          failedVaultIds: failed.map(({ vaultId }) => vaultId),
        },
      };
    },
    providesTags: (_result, _error, { vaultIds }) => vaultIds.map((id) => ({ type: 'Items', id })),
  }),
  items: builder.query<ItemResponse[], ItemsArg>({
    query: ({ vaultId, deleted = false }) => ({
      url: `/vaults/${vaultId}/items`,
      method: 'GET',
      params: deleted ? { deleted: true } : undefined,
    }),
    providesTags: (_result, _error, { vaultId }) => [{ type: 'Items', id: vaultId }],
  }),
  item: builder.query<ItemResponse, { vaultId: string; id: string }>({
    query: ({ vaultId, id }) => ({ url: `/vaults/${vaultId}/items/${id}`, method: 'GET' }),
    providesTags: (_result, _error, { vaultId }) => [{ type: 'Items', id: vaultId }],
  }),
  itemRevisions: builder.query<ItemRevisionResponse[], ItemRevisionsArg>({
    query: ({ vaultId, id }) => ({
      url: `/vaults/${vaultId}/items/${id}/revisions`,
      method: 'GET',
    }),
    providesTags: (_result, _error, { vaultId }) => [{ type: 'Items', id: vaultId }],
  }),
  createItem: builder.mutation<ItemResponse, CreateItemInput>({
    query: ({ vaultId, ...body }) => ({ url: `/vaults/${vaultId}/items`, method: 'POST', body }),
    invalidatesTags: (_result, _error, { vaultId }) => [{ type: 'Items', id: vaultId }],
  }),
  moveItem: builder.mutation<ItemResponse, MoveItemInput>({
    query: (input) => ({
      url: `/items/${input.id}/move`,
      method: 'POST',
      body: {
        targetVaultId: input.targetVaultId,
        folderId: input.folderId,
        revision: input.revision,
        encryptedItemKey: input.encryptedItemKey,
        itemKeyVaultKeyVersion: input.itemKeyVaultKeyVersion,
        encryptedPayload: input.encryptedPayload,
      },
    }),
    invalidatesTags: (_result, _error, { sourceVaultId, targetVaultId }) => [
      { type: 'Items', id: sourceVaultId },
      { type: 'Items', id: targetVaultId },
    ],
  }),
  updateItem: builder.mutation<ItemResponse, UpdateItemInput>({
    query: ({ vaultId, id, ...body }) => ({
      url: `/vaults/${vaultId}/items/${id}`,
      method: 'PUT',
      body,
    }),
    invalidatesTags: (_result, _error, { vaultId }) => [{ type: 'Items', id: vaultId }],
  }),
  trashItem: builder.mutation<void, ItemRef>({
    query: ({ vaultId, id }) => ({ url: `/vaults/${vaultId}/items/${id}`, method: 'DELETE' }),
    invalidatesTags: (_result, _error, { vaultId }) => [{ type: 'Items', id: vaultId }],
  }),
  restoreItem: builder.mutation<void, ItemRef>({
    query: ({ vaultId, id }) => ({
      url: `/vaults/${vaultId}/items/${id}/restore`,
      method: 'POST',
    }),
    invalidatesTags: (_result, _error, { vaultId }) => [{ type: 'Items', id: vaultId }],
  }),
  setItemFavorite: builder.mutation<void, SetItemFavoriteInput>({
    query: ({ vaultId, id, isFavorite }) => ({
      url: `/vaults/${vaultId}/items/${id}/favorite`,
      method: 'PUT',
      body: { isFavorite },
    }),
  }),
  purgeItem: builder.mutation<void, ItemRef>({
    query: ({ vaultId, id }) => ({
      url: `/vaults/${vaultId}/items/${id}`,
      method: 'DELETE',
      params: { permanent: true },
    }),
    invalidatesTags: (_result, _error, { vaultId }) => [{ type: 'Items', id: vaultId }],
  }),
  emptyTrash: builder.mutation<void, string>({
    query: (vaultId) => ({
      url: `/vaults/${vaultId}/items`,
      method: 'DELETE',
      params: { deleted: true },
    }),
    invalidatesTags: (_result, _error, vaultId) => [{ type: 'Items', id: vaultId }],
  }),
});

export function itemConflict(error: unknown): ItemResponse | undefined {
  if (!error || typeof error !== 'object' || !('status' in error) || error.status !== 409) return;
  const data = 'data' in error ? error.data : undefined;
  if (!data || typeof data !== 'object' || !('result' in data)) return;
  const result = data.result;
  return result && typeof result === 'object' && 'rowVersion' in result
    ? (result as ItemResponse)
    : undefined;
}
