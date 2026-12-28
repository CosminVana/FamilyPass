import { http, HttpResponse } from 'msw';

import type { CreateItemInput, ItemResponse, ItemRevisionResponse, UpdateItemInput } from '~/store';

import { MOCK_BASE_URL } from '../__mocks__/constants';

const MOCK_USER_ID = '11111111-2222-4333-8444-555555555555';
const MAX_REVISIONS = 10;
const MOCK_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

let items: ItemResponse[] = [];
let revisions: Record<string, ItemRevisionResponse[]> = {};
const FIRST_ROW_VERSION = 100;
let versionCounter = FIRST_ROW_VERSION;

const nextRowVersion = () => btoa(String(++versionCounter).padStart(8, '0'));

export const setMockItems = (next: ItemResponse[]) => {
  items = next;
};

export const setMockRevisions = (itemId: string, next: ItemRevisionResponse[]) => {
  revisions[itemId] = next;
};

export const getMockRevisions = (itemId: string) => revisions[itemId] ?? [];

export const getMockItems = () => items;

export const resetMockItems = () => {
  items = [];
  revisions = {};
  versionCounter = FIRST_ROW_VERSION;
};

const noAuthKey = (request: Request) => !request.headers.get('X-Auth-Key');

const conflict = (result?: ItemResponse) =>
  HttpResponse.json(
    { isValid: false, errors: { Conflict: ['Someone else changed this item.'] }, result },
    { status: 409 },
  );

export const itemHandlers = [
  http.get(`${MOCK_BASE_URL}/vaults/:vaultId/items`, ({ params, request }) => {
    const deleted = new URL(request.url).searchParams.get('deleted') === 'true';
    return HttpResponse.json(
      items.filter((i) => i.vaultId === params.vaultId && (i.deletedAt !== null) === deleted),
    );
  }),
  http.get(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id/revisions`, ({ params }) => {
    const item = items.find((i) => i.id === params.id && i.vaultId === params.vaultId);
    return item
      ? HttpResponse.json(revisions[item.id] ?? [])
      : new HttpResponse(null, { status: 404 });
  }),
  http.get(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id`, ({ params }) => {
    const item = items.find((i) => i.id === params.id && i.vaultId === params.vaultId);
    return item ? HttpResponse.json(item) : new HttpResponse(null, { status: 404 });
  }),
  http.post<{ vaultId: string }, Omit<CreateItemInput, 'vaultId'>>(
    `${MOCK_BASE_URL}/vaults/:vaultId/items`,
    async ({ params, request }) => {
      if (noAuthKey(request)) return new HttpResponse(null, { status: 403 });
      const body = await request.json();
      if (items.some((i) => i.id === body.id)) return conflict();

      const created: ItemResponse = {
        id: body.id,
        vaultId: params.vaultId,
        folderId: body.folderId ?? null,
        encryptedItemKey: body.encryptedItemKey,
        itemKeyVaultKeyVersion: body.itemKeyVaultKeyVersion,
        encryptedPayload: body.encryptedPayload,
        revision: 1,
        updatedAt: new Date().toISOString(),
        updatedByUserId: MOCK_USER_ID,
        deletedAt: null,
        deletedByUserId: null,
        purgeAt: null,
        rowVersion: nextRowVersion(),
        isFavorite: false,
      };
      items = [...items, created];
      return HttpResponse.json(created, { status: 201 });
    },
  ),
  http.put<{ vaultId: string; id: string }, Omit<UpdateItemInput, 'vaultId' | 'id'>>(
    `${MOCK_BASE_URL}/vaults/:vaultId/items/:id`,
    async ({ params, request }) => {
      if (noAuthKey(request)) return new HttpResponse(null, { status: 403 });
      const current = items.find((i) => i.id === params.id && i.vaultId === params.vaultId);
      if (!current) return new HttpResponse(null, { status: 404 });

      const body = await request.json();
      if (body.rowVersion !== current.rowVersion) return conflict(current);
      if (body.revision !== current.revision + 1) {
        return HttpResponse.json(
          { isValid: false, errors: { Revision: ['Wrong revision.'] } },
          { status: 400 },
        );
      }

      revisions[current.id] = [
        {
          revision: current.revision,
          encryptedPayload: current.encryptedPayload,
          createdByUserId: current.updatedByUserId,
          createdAt: current.updatedAt,
        },
        ...(revisions[current.id] ?? []),
      ].slice(0, MAX_REVISIONS);

      const updated: ItemResponse = {
        ...current,
        folderId: body.folderId ?? null,
        encryptedPayload: body.encryptedPayload,
        revision: body.revision,
        updatedAt: new Date().toISOString(),
        updatedByUserId: MOCK_USER_ID,
        rowVersion: nextRowVersion(),
      };
      items = items.map((i) => (i.id === updated.id ? updated : i));
      return HttpResponse.json(updated);
    },
  ),
  http.delete(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id`, ({ params, request }) => {
    if (noAuthKey(request)) return new HttpResponse(null, { status: 403 });
    const item = items.find((i) => i.id === params.id && i.vaultId === params.vaultId);
    if (!item) return new HttpResponse(null, { status: 404 });

    if (new URL(request.url).searchParams.get('permanent') === 'true') {
      if (item.deletedAt === null) {
        return HttpResponse.json(
          { isValid: false, errors: { DeletedAt: ['Move the item to the trash first.'] } },
          { status: 400 },
        );
      }
      items = items.filter((i) => i.id !== item.id);
      delete revisions[item.id];
      return new HttpResponse(null, { status: 204 });
    }

    if (item.deletedAt === null) {
      const deletedAt = new Date().toISOString();
      const purgeAt = new Date(Date.now() + MOCK_RETENTION_DAYS * DAY_MS).toISOString();
      items = items.map((i) =>
        i.id === item.id ? { ...i, deletedAt, deletedByUserId: MOCK_USER_ID, purgeAt } : i,
      );
    }
    return new HttpResponse(null, { status: 204 });
  }),
  http.put<{ vaultId: string; id: string }, { isFavorite: boolean }>(
    `${MOCK_BASE_URL}/vaults/:vaultId/items/:id/favorite`,
    async ({ params, request }) => {
      if (noAuthKey(request)) return new HttpResponse(null, { status: 403 });
      const item = items.find((i) => i.id === params.id && i.vaultId === params.vaultId);
      if (!item) return new HttpResponse(null, { status: 404 });
      const { isFavorite } = await request.json();
      items = items.map((i) => (i.id === item.id ? { ...i, isFavorite } : i));
      return new HttpResponse(null, { status: 204 });
    },
  ),
  http.post(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id/restore`, ({ params, request }) => {
    if (noAuthKey(request)) return new HttpResponse(null, { status: 403 });
    const item = items.find((i) => i.id === params.id && i.vaultId === params.vaultId);
    if (!item) return new HttpResponse(null, { status: 404 });

    items = items.map((i) =>
      i.id === item.id ? { ...i, deletedAt: null, deletedByUserId: null, purgeAt: null } : i,
    );
    return new HttpResponse(null, { status: 204 });
  }),
];
