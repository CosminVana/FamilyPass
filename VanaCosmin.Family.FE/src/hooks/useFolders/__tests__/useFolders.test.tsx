import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { type AccountKeysResponse, LOCKED_ERROR, setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { TEST_FOLDER_ID, TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { serverFolder } from '~/test/folders';
import { setMockServerAccount } from '~/test/handlers/account';
import { getMockFolders, setMockFolders } from '~/test/handlers/folders';
import { makeTestVault } from '~/test/items';
import { server } from '~/test/server';

import { decryptFolder } from '../common';
import { classifyFolderError, useFolderActions } from '../useFolderActions';
import { useFolders } from '../useFolders';

const OTHER_VAULT_ID = '99887766-5544-4332-8110-ffeeddccbbaa';
const CHILD_ID = 'fedcba98-7654-4321-8fed-cba987654321';

const wrapper = ({ children }: PropsWithChildren) => (
  <Provider store={setupStore({ auth: { status: 'signedIn' } })}>{children}</Provider>
);

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const account = (...vaults: ReturnType<typeof makeTestVault>['vault'][]) =>
  setMockServerAccount({ keys: {} as AccountKeysResponse, vaults });

describe('useFolders', () => {
  it('decrypts the folders of the requested vaults only, and empties on lock', async () => {
    const { vault } = makeTestVault();
    const other = makeTestVault({ id: OTHER_VAULT_ID }).vault;
    account(vault, other);
    setMockFolders([
      serverFolder(vault, TEST_FOLDER_ID, 'Banking'),
      serverFolder(vault, CHILD_ID, 'Cards', TEST_FOLDER_ID),
      serverFolder(other, 'abababab-0000-4000-8000-000000000001', 'Elsewhere'),
    ]);

    const { result } = renderHook(() => useFolders([TEST_VAULT_ID]), { wrapper });

    await waitFor(() =>
      expect(result.current.folders.map((f) => f.name).toSorted()).toEqual(['Banking', 'Cards']),
    );
    expect(result.current.isLoading).toBe(false);
    expect(result.current.folders.find((f) => f.id === CHILD_ID)?.parentFolderId).toBe(
      TEST_FOLDER_ID,
    );

    keyRing.lock();
    await waitFor(() => expect(result.current.folders).toEqual([]));
  });

  it('asks for nothing without vaults and ignores vaults the user is not an active member of', async () => {
    const invited = makeTestVault().vault;
    invited.membership.status = 'Invited';
    account(invited);
    setMockFolders([serverFolder(makeTestVault().vault, TEST_FOLDER_ID, 'Banking')]);

    const none = renderHook(() => useFolders([]), { wrapper });
    expect(none.result.current).toEqual({ folders: [], isLoading: false, isError: false });

    const { result } = renderHook(() => useFolders([TEST_VAULT_ID]), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.folders).toEqual([]);
  });

  it('shows the folders of the vaults that loaded when another vault fails', async () => {
    const { vault } = makeTestVault();
    const other = makeTestVault({ id: OTHER_VAULT_ID }).vault;
    account(vault, other);
    setMockFolders([serverFolder(vault, TEST_FOLDER_ID, 'Banking')]);
    server.use(
      http.get(`${MOCK_BASE_URL}/vaults/${OTHER_VAULT_ID}/folders`, () =>
        HttpResponse.json(null, { status: 500 }),
      ),
    );

    const { result } = renderHook(() => useFolders([TEST_VAULT_ID, OTHER_VAULT_ID]), {
      wrapper,
    });

    await waitFor(() => expect(result.current.folders.map((f) => f.name)).toEqual(['Banking']));
    expect(result.current.isError).toBe(false);
  });
});

describe('classifyFolderError', () => {
  it.each([
    ['a locked key ring', { status: 'CUSTOM_ERROR', error: LOCKED_ERROR }, 'locked'],
    ['a 403', { status: 403, data: null }, 'forbidden'],
    ['a 404', { status: 404, data: null }, 'forbidden'],
    ['a 409', { status: 409, data: { errors: { Conflict: ['x'] } } }, 'conflict'],
    ['a refused parent', { status: 400, data: { errors: { ParentFolderId: ['x'] } } }, 'invalid'],
    ['another 400', { status: 400, data: { errors: { EncryptedName: ['x'] } } }, 'failed'],
    ['something unexpected', new Error('x'), 'failed'],
  ])('maps %s', (_, error, expected) => {
    expect(classifyFolderError(error)).toBe(expected);
  });
});

describe('useFolderActions', () => {
  const setup = async () => {
    const { vault } = makeTestVault({ type: 'Personal' });
    account(vault);
    const hook = renderHook(() => ({ actions: useFolderActions(), list: useFolders([vault.id]) }), {
      wrapper,
    });
    await waitFor(() => expect(hook.result.current.list.isLoading).toBe(false));
    return { vault, ...hook };
  };

  it('creates, renames, moves and deletes folders with names encrypted for each folder', async () => {
    const { vault, result } = await setup();

    expect(
      await result.current.actions.create(vault.id, { name: 'Banking', parentFolderId: null }),
    ).toBe('done');
    const [created] = getMockFolders();
    expect(created.keyVersion).toBe(vault.currentKeyVersion);
    expect(decryptFolder(vault, created).name).toBe('Banking');

    await waitFor(() => expect(result.current.list.folders).toHaveLength(1));
    expect(
      await result.current.actions.create(vault.id, { name: 'Cards', parentFolderId: created.id }),
    ).toBe('done');
    await waitFor(() => expect(result.current.list.folders).toHaveLength(2));
    const cards = result.current.list.folders.find((f) => f.name === 'Cards')!;
    expect(cards.parentFolderId).toBe(created.id);

    expect(
      await result.current.actions.update(cards, { name: 'Credit cards', parentFolderId: null }),
    ).toBe('done');
    await waitFor(() =>
      expect(result.current.list.folders.find((f) => f.id === cards.id)).toMatchObject({
        name: 'Credit cards',
        parentFolderId: null,
      }),
    );

    const banking = result.current.list.folders.find((f) => f.name === 'Banking')!;
    expect(await result.current.actions.remove(banking)).toBe('done');
    await waitFor(() =>
      expect(result.current.list.folders.map((f) => f.name)).toEqual(['Credit cards']),
    );
  });

  it('reports a stale folder as a conflict and a cycle as an invalid parent', async () => {
    const { vault, result } = await setup();
    setMockFolders([
      serverFolder(vault, TEST_FOLDER_ID, 'Banking'),
      serverFolder(vault, CHILD_ID, 'Cards', TEST_FOLDER_ID),
    ]);
    const { result: list } = renderHook(() => useFolders([vault.id]), { wrapper });
    await waitFor(() => expect(list.current.folders).toHaveLength(2));
    const banking = list.current.folders.find((f) => f.id === TEST_FOLDER_ID)!;

    expect(
      await result.current.actions.update(banking, { name: 'Banking', parentFolderId: CHILD_ID }),
    ).toBe('invalid');

    const stale = { ...banking, source: { ...banking.source, rowVersion: btoa('00000099') } };
    expect(await result.current.actions.update(stale, { name: 'Bank', parentFolderId: null })).toBe(
      'conflict',
    );
  });

  it('encrypts again under the new key after a rotation refused the old key version', async () => {
    const { vault, result } = await setup();
    const rotated = makeTestVault({ type: 'Personal', keyVersion: 2 }).vault;
    let attempts = 0;
    server.use(
      http.post(`${MOCK_BASE_URL}/vaults/:vaultId/folders`, async ({ request }) => {
        attempts += 1;
        const body = (await request.clone().json()) as { keyVersion: number };
        if (body.keyVersion !== 2) {
          account(rotated);
          return HttpResponse.json(
            { isValid: false, errors: { KeyVersion: ['Rotated.'] } },
            { status: 400 },
          );
        }
        return undefined;
      }),
    );

    expect(
      await result.current.actions.create(vault.id, { name: 'Banking', parentFolderId: null }),
    ).toBe('done');
    expect(attempts).toBe(2);
    expect(getMockFolders()[0].keyVersion).toBe(2);
    expect(decryptFolder(rotated, getMockFolders()[0]).name).toBe('Banking');
  });

  it('reports why an action did not work instead of throwing', async () => {
    const { vault, result } = await setup();
    server.use(
      http.post(`${MOCK_BASE_URL}/vaults/:vaultId/folders`, () =>
        HttpResponse.json({ isValid: false }, { status: 403 }),
      ),
    );

    expect(await result.current.actions.create(vault.id, { name: 'A', parentFolderId: null })).toBe(
      'forbidden',
    );
    expect(
      await result.current.actions.create(OTHER_VAULT_ID, { name: 'A', parentFolderId: null }),
    ).toBe('forbidden');

    keyRing.lock();
    expect(await result.current.actions.create(vault.id, { name: 'A', parentFolderId: null })).toBe(
      'locked',
    );
  });
});
