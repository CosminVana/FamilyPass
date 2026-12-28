import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { type AccountKeysResponse, setupStore } from '~/store';
import { MOCK_BASE_URL } from '~/test/__mocks__/constants';
import { TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { setMockServerAccount } from '~/test/handlers/account';
import { setMockItems } from '~/test/handlers/items';
import { makeTestVault, serverItem } from '~/test/items';
import { server } from '~/test/server';

import { VaultDataProvider } from '../context';
import { encryptNewItem } from '../itemCrypto';
import { useAllDecryptedItems } from '../useAllDecryptedItems';

const OTHER_VAULT_ID = '99887766-5544-4332-8110-ffeeddccbbaa';

const wrapper = ({ children }: PropsWithChildren) => (
  <Provider store={setupStore({ auth: { status: 'signedIn' } })}>
    <VaultDataProvider>{children}</VaultDataProvider>
  </Provider>
);

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const login = (title: string) => ({ type: 'login' as const, title, password: 'secret' });

function serveTwoVaults() {
  const mine = makeTestVault({ id: TEST_VAULT_ID, name: 'My vault', type: 'Personal' });
  const other = makeTestVault({ id: OTHER_VAULT_ID, name: 'Streaming', type: 'Shared' });
  setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [mine.vault, other.vault] });
  setMockItems([
    serverItem(encryptNewItem(mine.vault, login('GitHub')).request),
    serverItem(encryptNewItem(other.vault, login('Netflix')).request),
  ]);
}

describe('useAllDecryptedItems', () => {
  it('loads and decrypts the items of every vault, with the vault names', async () => {
    serveTwoVaults();

    const { result } = renderHook(() => useAllDecryptedItems(), { wrapper });

    expect(result.current.items).toEqual([]);
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    expect(result.current.isLoading).toBe(false);
    expect(
      result.current.items.map((i) => i.status === 'ok' && [i.vaultId, i.payload.title]),
    ).toEqual([
      [TEST_VAULT_ID, 'GitHub'],
      [OTHER_VAULT_ID, 'Netflix'],
    ]);
    expect(result.current.vaults.map((v) => v.name)).toEqual(['My vault', 'Streaming']);
  });

  it('is empty and not loading when the user has no items', async () => {
    const mine = makeTestVault({ name: 'My vault', type: 'Personal' });
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [mine.vault] });

    const { result } = renderHook(() => useAllDecryptedItems(), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.items).toEqual([]);
    expect(result.current.isError).toBe(false);
  });

  it('still lists the other vaults when one of them cannot be read', async () => {
    serveTwoVaults();
    server.use(
      http.get(
        `${MOCK_BASE_URL}/vaults/${OTHER_VAULT_ID}/items`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    );

    const { result } = renderHook(() => useAllDecryptedItems(), { wrapper });

    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.failedVaultIds).toEqual([OTHER_VAULT_ID]);
    expect(result.current.isError).toBe(false);
  });

  it('reports an error when no vault can be read', async () => {
    serveTwoVaults();
    server.use(
      http.get(
        `${MOCK_BASE_URL}/vaults/:vaultId/items`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    );

    const { result } = renderHook(() => useAllDecryptedItems(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.items).toEqual([]);
  });

  it('forgets the decrypted items when the key ring locks', async () => {
    serveTwoVaults();
    const { result } = renderHook(() => useAllDecryptedItems(), { wrapper });
    await waitFor(() => expect(result.current.items).toHaveLength(2));

    keyRing.lock();

    await waitFor(() => expect(result.current.items).toEqual([]));
    expect(result.current.vaults).toEqual([]);
  });
});
