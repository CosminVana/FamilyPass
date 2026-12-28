import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fromBase64, keyRing } from '~/crypto';
import { api, itemConflict, setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { getMockItems, setMockItems, setMockRevisions } from '~/test/handlers/items';
import { serverItem } from '~/test/items';
import { server } from '~/test/server';

import { LOCKED_ERROR } from '../baseQuery';

const stored = serverItem({
  vaultId: TEST_VAULT_ID,
  id: 'aaaaaaaa-0000-4000-8000-000000000001',
  folderId: null,
  encryptedItemKey: 'AQID',
  itemKeyVaultKeyVersion: 1,
  encryptedPayload: 'AQIDBA==',
});

const createInput = {
  vaultId: TEST_VAULT_ID,
  id: 'bbbbbbbb-0000-4000-8000-000000000002',
  folderId: null,
  encryptedItemKey: 'AQID',
  itemKeyVaultKeyVersion: 1,
  encryptedPayload: 'AQIDBA==',
} as const;

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

describe('items API', () => {
  it('lists the live items of a vault and, on request, the trash', async () => {
    setMockItems([
      stored,
      { ...stored, id: 'cccccccc-0000-4000-8000-000000000003', deletedAt: '2026-12-14T09:00:00Z' },
    ]);
    const store = setupStore({ auth: { status: 'signedIn' } });

    const live = await store.dispatch(api.endpoints.items.initiate({ vaultId: TEST_VAULT_ID }));
    const trash = await store.dispatch(
      api.endpoints.items.initiate({ vaultId: TEST_VAULT_ID, deleted: true }),
    );

    expect(live.data?.map((i) => i.id)).toEqual([stored.id]);
    expect(trash.data?.map((i) => i.deletedAt !== null)).toEqual([true]);
  });

  it('reads one item', async () => {
    setMockItems([stored]);
    const store = setupStore({ auth: { status: 'signedIn' } });

    const result = await store.dispatch(
      api.endpoints.item.initiate({ vaultId: TEST_VAULT_ID, id: stored.id }),
    );
    const missing = await store.dispatch(
      api.endpoints.item.initiate({
        vaultId: TEST_VAULT_ID,
        id: 'dddddddd-0000-4000-8000-000000000004',
      }),
    );

    expect(result.data).toEqual(stored);
    expect(missing.error).toMatchObject({ status: 404 });
  });

  it('reads the earlier versions of an item, and nothing for an unknown item', async () => {
    setMockItems([stored]);
    setMockRevisions(stored.id, [
      {
        revision: 1,
        encryptedPayload: 'AQIDBA==',
        createdByUserId: 'u',
        createdAt: '2026-12-01T09:00:00Z',
      },
    ]);
    const store = setupStore({ auth: { status: 'signedIn' } });

    const result = await store.dispatch(
      api.endpoints.itemRevisions.initiate({ vaultId: TEST_VAULT_ID, id: stored.id }),
    );
    const missing = await store.dispatch(
      api.endpoints.itemRevisions.initiate({
        vaultId: TEST_VAULT_ID,
        id: 'dddddddd-0000-4000-8000-000000000004',
      }),
    );

    expect(result.data?.map((r) => r.revision)).toEqual([1]);
    expect(missing.error).toMatchObject({ status: 404 });
  });

  it('creates an item with the auth key and without repeating the vault id in the body', async () => {
    let seen: { body: Record<string, unknown>; authKey: string | null } | undefined;
    server.use(
      http.post(`${MOCK_BASE_URL}/vaults/:vaultId/items`, async ({ request }) => {
        seen = {
          body: (await request.json()) as Record<string, unknown>,
          authKey: request.headers.get('X-Auth-Key'),
        };
        return HttpResponse.json(stored, { status: 201 });
      }),
    );
    const store = setupStore({ auth: { status: 'signedIn' } });

    const result = await store.dispatch(api.endpoints.createItem.initiate(createInput));

    expect(result.data).toEqual(stored);
    expect(seen?.body).toEqual({
      id: createInput.id,
      folderId: null,
      encryptedItemKey: 'AQID',
      itemKeyVaultKeyVersion: 1,
      encryptedPayload: 'AQIDBA==',
    });
    expect(fromBase64(seen!.authKey!)).toEqual(keyRing.authKey());
  });

  it('updates an item with the revision and the row version it is based on', async () => {
    setMockItems([stored]);
    const store = setupStore({ auth: { status: 'signedIn' } });

    const result = await store.dispatch(
      api.endpoints.updateItem.initiate({
        vaultId: TEST_VAULT_ID,
        id: stored.id,
        encryptedPayload: 'BQYH',
        revision: 2,
        rowVersion: stored.rowVersion,
        folderId: null,
      }),
    );

    expect(result.data).toMatchObject({ id: stored.id, revision: 2, encryptedPayload: 'BQYH' });
    expect(result.data?.rowVersion).not.toBe(stored.rowVersion);
    expect(getMockItems()[0].revision).toBe(2);
  });

  it('answers a stale row version with the current server version', async () => {
    setMockItems([
      { ...stored, revision: 2, rowVersion: btoa('00000009'), encryptedPayload: 'THEIRS' },
    ]);
    const store = setupStore({ auth: { status: 'signedIn' } });

    const result = await store.dispatch(
      api.endpoints.updateItem.initiate({
        vaultId: TEST_VAULT_ID,
        id: stored.id,
        encryptedPayload: 'BQYH',
        revision: 2,
        rowVersion: stored.rowVersion,
        folderId: null,
      }),
    );

    expect(result.error).toMatchObject({ status: 409 });
    expect(itemConflict(result.error)).toMatchObject({
      revision: 2,
      rowVersion: btoa('00000009'),
      encryptedPayload: 'THEIRS',
    });
  });

  it('treats a duplicate id as a conflict without an item', async () => {
    setMockItems([stored]);
    const store = setupStore({ auth: { status: 'signedIn' } });

    const result = await store.dispatch(
      api.endpoints.createItem.initiate({ ...createInput, id: stored.id }),
    );

    expect(result.error).toMatchObject({ status: 409 });
    expect(itemConflict(result.error)).toBeUndefined();
  });

  it.each([
    ['a network error', { status: 'FETCH_ERROR', error: 'x' }],
    ['a 400', { status: 400, data: { errors: { Revision: ['x'] } } }],
    ['a 409 without a body', { status: 409, data: null }],
    ['a 409 whose result is not an item', { status: 409, data: { result: 'x' } }],
    ['nothing', undefined],
  ])('itemConflict ignores %s', (_, error) => {
    expect(itemConflict(error)).toBeUndefined();
  });

  it('reloads the vault’s items after a change', async () => {
    setMockItems([stored]);
    const store = setupStore({ auth: { status: 'signedIn' } });
    const subscription = store.dispatch(api.endpoints.items.initiate({ vaultId: TEST_VAULT_ID }));
    await subscription;

    await store.dispatch(api.endpoints.createItem.initiate(createInput));

    await expect
      .poll(() => api.endpoints.items.select({ vaultId: TEST_VAULT_ID })(store.getState()).data)
      .toHaveLength(2);
    subscription.unsubscribe();
  });

  it('sends nothing while the key ring is locked', async () => {
    keyRing.lock();
    const store = setupStore({ auth: { status: 'signedIn' } });

    const result = await store.dispatch(api.endpoints.createItem.initiate(createInput));

    expect(result.error).toMatchObject({ status: 'CUSTOM_ERROR', error: LOCKED_ERROR });
    expect(getMockItems()).toEqual([]);
  });
});
