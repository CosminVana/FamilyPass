import { renderHook, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { LOCKED_ERROR, setupStore, useAllItemsQuery, useItemQuery } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { getMockItems, setMockItems } from '~/test/handlers/items';
import { serverItem } from '~/test/items';
import { server } from '~/test/server';

import { classifyFavoriteError, useItemFavorite } from '../useItemFavorite';

const request = {
  vaultId: TEST_VAULT_ID,
  id: 'aaaaaaaa-0000-4000-8000-000000000001',
  folderId: null,
  encryptedItemKey: 'AQID',
  itemKeyVaultKeyVersion: 1,
  encryptedPayload: 'AQIDBA==',
} as const;
const ref = { vaultId: TEST_VAULT_ID, id: request.id };

const wrapper = ({ children }: PropsWithChildren) => (
  <Provider store={setupStore({ auth: { status: 'signedIn' } })}>{children}</Provider>
);

const setup = async () => {
  setMockItems([serverItem(request)]);
  const hook = renderHook(
    () => ({
      favorite: useItemFavorite(),
      list: useAllItemsQuery({ vaultIds: [TEST_VAULT_ID] }),
      item: useItemQuery(ref),
    }),
    { wrapper },
  );
  await waitFor(() => expect(hook.result.current.list.data?.items).toHaveLength(1));
  await waitFor(() => expect(hook.result.current.item.data).toBeDefined());
  return hook;
};

const cached = (result: Awaited<ReturnType<typeof setup>>['result']) => ({
  list: result.current.list.data?.items[0].isFavorite,
  item: result.current.item.data?.isFavorite,
});

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

describe('classifyFavoriteError', () => {
  it.each([
    ['a locked key ring', { status: 'CUSTOM_ERROR', error: LOCKED_ERROR }, 'locked'],
    ['a 403', { status: 403, data: null }, 'forbidden'],
    ['a 404', { status: 404, data: null }, 'forbidden'],
    ['a network error', { status: 'FETCH_ERROR', error: 'x' }, 'failed'],
    ['something unexpected', new Error('x'), 'failed'],
  ])('maps %s', (_, error, expected) => {
    expect(classifyFavoriteError(error)).toBe(expected);
  });
});

describe('useItemFavorite', () => {
  it('shows the star at once, before the API answers, and keeps it', async () => {
    const { result } = await setup();
    server.use(
      http.put(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id/favorite`, async () => {
        await delay(150);
        return undefined;
      }),
    );

    const pending = result.current.favorite.setFavorite(ref, true);

    await waitFor(() => expect(cached(result)).toEqual({ list: true, item: true }));
    expect(getMockItems()[0].isFavorite).toBe(false);
    expect(await pending).toBe('done');
    expect(getMockItems()[0].isFavorite).toBe(true);
    expect(cached(result)).toEqual({ list: true, item: true });
  });

  it('takes the star back and says why when the API refuses', async () => {
    const { result } = await setup();
    server.use(
      http.put(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id/favorite`, async () => {
        await delay(50);
        return new HttpResponse(null, { status: 404 });
      }),
    );

    const pending = result.current.favorite.setFavorite(ref, true);
    await waitFor(() => expect(cached(result).list).toBe(true));

    expect(await pending).toBe('forbidden');
    await waitFor(() => expect(cached(result)).toEqual({ list: false, item: false }));
  });

  it('does not refetch the items after a change', async () => {
    const { result } = await setup();
    let fetches = 0;
    server.use(
      http.get(`${MOCK_BASE_URL}/vaults/:vaultId/items*`, () => {
        fetches += 1;
        return undefined;
      }),
    );

    expect(await result.current.favorite.setFavorite(ref, true)).toBe('done');
    await delay(50);

    expect(fetches).toBe(0);
  });

  it('reports a locked key ring and keeps the star as it was', async () => {
    const { result } = await setup();
    keyRing.lock();

    expect(await result.current.favorite.setFavorite(ref, true)).toBe('locked');
    await waitFor(() => expect(cached(result)).toEqual({ list: false, item: false }));
  });
});
