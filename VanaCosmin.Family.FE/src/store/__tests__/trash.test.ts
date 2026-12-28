import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fromBase64, keyRing } from '~/crypto';
import { api, setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { getMockItems, setMockItems } from '~/test/handlers/items';
import { serverItem } from '~/test/items';
import { server } from '~/test/server';

import { LOCKED_ERROR } from '../baseQuery';

const OTHER_VAULT_ID = '99887766-5544-4332-8110-ffeeddccbbaa';

const item = (
  id: string,
  overrides: Parameters<typeof serverItem>[1] = {},
  vaultId = TEST_VAULT_ID,
) =>
  serverItem(
    {
      vaultId,
      id,
      folderId: null,
      encryptedItemKey: 'AQID',
      itemKeyVaultKeyVersion: 1,
      encryptedPayload: 'AQIDBA==',
    },
    overrides,
  );

const live = item('aaaaaaaa-0000-4000-8000-000000000001');
const trashed = item('bbbbbbbb-0000-4000-8000-000000000002', {
  deletedAt: '2026-12-10T09:00:00Z',
  purgeAt: '2027-01-09T09:00:00Z',
});

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

describe('trash API', () => {
  it('moves an item to the trash with the auth key and no body', async () => {
    let seen: { url: string; authKey: string | null; body: string } | undefined;
    server.use(
      http.delete(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id`, async ({ request }) => {
        seen = {
          url: request.url,
          authKey: request.headers.get('X-Auth-Key'),
          body: await request.text(),
        };
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const store = setupStore({ auth: { status: 'signedIn' } });

    const result = await store.dispatch(
      api.endpoints.trashItem.initiate({ vaultId: TEST_VAULT_ID, id: live.id }),
    );

    expect(result.error).toBeUndefined();
    expect(seen?.url).toBe(`${MOCK_BASE_URL}/vaults/${TEST_VAULT_ID}/items/${live.id}`);
    expect(seen?.body).toBe('');
    expect(fromBase64(seen!.authKey!)).toEqual(keyRing.authKey());
  });

  it('restores an item with a POST to its restore address', async () => {
    let seen: { url: string; method: string; authKey: string | null } | undefined;
    server.use(
      http.post(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id/restore`, ({ request }) => {
        seen = {
          url: request.url,
          method: request.method,
          authKey: request.headers.get('X-Auth-Key'),
        };
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const store = setupStore({ auth: { status: 'signedIn' } });

    await store.dispatch(
      api.endpoints.restoreItem.initiate({ vaultId: TEST_VAULT_ID, id: trashed.id }),
    );

    expect(seen?.url).toBe(`${MOCK_BASE_URL}/vaults/${TEST_VAULT_ID}/items/${trashed.id}/restore`);
    expect(fromBase64(seen!.authKey!)).toEqual(keyRing.authKey());
  });

  it('deletes for good with ?permanent=true', async () => {
    let url: string | undefined;
    server.use(
      http.delete(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id`, ({ request }) => {
        url = request.url;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const store = setupStore({ auth: { status: 'signedIn' } });

    await store.dispatch(
      api.endpoints.purgeItem.initiate({ vaultId: TEST_VAULT_ID, id: trashed.id }),
    );

    expect(url).toBe(`${MOCK_BASE_URL}/vaults/${TEST_VAULT_ID}/items/${trashed.id}?permanent=true`);
  });

  it('refreshes the live items and the trash of the vault after a change', async () => {
    setMockItems([live, trashed]);
    const store = setupStore({ auth: { status: 'signedIn' } });
    const liveQuery = store.dispatch(api.endpoints.items.initiate({ vaultId: TEST_VAULT_ID }));
    const trashQuery = store.dispatch(
      api.endpoints.items.initiate({ vaultId: TEST_VAULT_ID, deleted: true }),
    );
    await Promise.all([liveQuery, trashQuery]);

    await store.dispatch(api.endpoints.trashItem.initiate({ vaultId: TEST_VAULT_ID, id: live.id }));

    await expect
      .poll(
        () =>
          api.endpoints.items.select({ vaultId: TEST_VAULT_ID, deleted: true })(store.getState())
            .data,
      )
      .toHaveLength(2);
    await expect
      .poll(() => api.endpoints.items.select({ vaultId: TEST_VAULT_ID })(store.getState()).data)
      .toHaveLength(0);
    liveQuery.unsubscribe();
    trashQuery.unsubscribe();
  });

  it('removes a purged item from the server', async () => {
    setMockItems([live, trashed]);
    const store = setupStore({ auth: { status: 'signedIn' } });

    await store.dispatch(
      api.endpoints.purgeItem.initiate({ vaultId: TEST_VAULT_ID, id: trashed.id }),
    );

    expect(getMockItems().map((i) => i.id)).toEqual([live.id]);
  });

  it('sends nothing while the key ring is locked', async () => {
    setMockItems([live]);
    keyRing.lock();
    const store = setupStore({ auth: { status: 'signedIn' } });

    const result = await store.dispatch(
      api.endpoints.trashItem.initiate({ vaultId: TEST_VAULT_ID, id: live.id }),
    );

    expect(result.error).toMatchObject({ status: 'CUSTOM_ERROR', error: LOCKED_ERROR });
    expect(getMockItems()[0].deletedAt).toBeNull();
  });

  it('lists the trash of several vaults at once and reports a vault that fails', async () => {
    setMockItems([
      live,
      trashed,
      item('cccccccc-0000-4000-8000-000000000003', { deletedAt: 'x' }, OTHER_VAULT_ID),
    ]);
    server.use(
      http.get(`${MOCK_BASE_URL}/vaults/:vaultId/items`, ({ params, request }) =>
        params.vaultId === OTHER_VAULT_ID
          ? new HttpResponse(null, { status: 500 })
          : HttpResponse.json(
              new URL(request.url).searchParams.get('deleted') === 'true' ? [trashed] : [live],
            ),
      ),
    );
    const store = setupStore({ auth: { status: 'signedIn' } });

    const trash = await store.dispatch(
      api.endpoints.allItems.initiate({ vaultIds: [TEST_VAULT_ID, OTHER_VAULT_ID], deleted: true }),
    );
    const items = await store.dispatch(
      api.endpoints.allItems.initiate({ vaultIds: [TEST_VAULT_ID, OTHER_VAULT_ID] }),
    );

    expect(trash.data?.items.map((i) => i.id)).toEqual([trashed.id]);
    expect(trash.data?.failedVaultIds).toEqual([OTHER_VAULT_ID]);
    expect(items.data?.items.map((i) => i.id)).toEqual([live.id]);
  });
});
