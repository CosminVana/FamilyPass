import { renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { LOCKED_ERROR, setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { getMockItems, setMockItems } from '~/test/handlers/items';
import { serverItem } from '~/test/items';
import { server } from '~/test/server';

import { classifyTrashError, useItemTrash } from '../useItemTrash';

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

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

describe('classifyTrashError', () => {
  it.each([
    ['a locked key ring', { status: 'CUSTOM_ERROR', error: LOCKED_ERROR }, 'locked'],
    ['a 403', { status: 403, data: null }, 'forbidden'],
    ['a 404', { status: 404, data: null }, 'forbidden'],
    ['a 400', { status: 400, data: { errors: {} } }, 'failed'],
    ['a network error', { status: 'FETCH_ERROR', error: 'x' }, 'failed'],
    ['something unexpected', new Error('x'), 'failed'],
  ])('maps %s', (_, error, expected) => {
    expect(classifyTrashError(error)).toBe(expected);
  });
});

describe('useItemTrash', () => {
  it('trashes, restores and purges an item and reports "done"', async () => {
    setMockItems([serverItem(request)]);
    const { result } = renderHook(() => useItemTrash(), { wrapper });

    expect(await result.current.trash(ref)).toBe('done');
    expect(getMockItems()[0].deletedAt).not.toBeNull();

    expect(await result.current.restore(ref)).toBe('done');
    expect(getMockItems()[0].deletedAt).toBeNull();

    await result.current.trash(ref);
    expect(await result.current.purge(ref)).toBe('done');
    expect(getMockItems()).toEqual([]);
  });

  it('reports why an action did not work instead of throwing', async () => {
    setMockItems([serverItem(request)]);
    const { result } = renderHook(() => useItemTrash(), { wrapper });

    expect(await result.current.purge(ref)).toBe('failed');

    server.use(
      http.post(`${MOCK_BASE_URL}/vaults/:vaultId/items/:id/restore`, () =>
        HttpResponse.json({ isValid: false }, { status: 403 }),
      ),
    );
    expect(await result.current.restore(ref)).toBe('forbidden');

    keyRing.lock();
    expect(await result.current.trash(ref)).toBe('locked');
  });
});
