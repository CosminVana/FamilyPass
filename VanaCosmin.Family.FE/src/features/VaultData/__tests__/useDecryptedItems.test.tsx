import { act, renderHook, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fromBase64, keyRing, toBase64 } from '~/crypto';
import { type AccountKeysResponse, setupStore } from '~/store';
import { unlockTestKeyRing } from '~/test/crypto';
import { setMockServerAccount } from '~/test/handlers/account';
import { setMockItems } from '~/test/handlers/items';
import { makeTestVault, serverItem } from '~/test/items';

import { VaultDataProvider } from '../context';
import { encryptNewItem } from '../itemCrypto';
import { useDecryptedItems } from '../useDecryptedItems';

const wrapper = ({ children }: PropsWithChildren) => (
  <Provider store={setupStore({ auth: { status: 'signedIn' } })}>
    <VaultDataProvider>{children}</VaultDataProvider>
  </Provider>
);

const login = (title: string) => ({ type: 'login' as const, title, password: 'secret' });

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const serveVault = (itemCount: number, { trashed = 0 } = {}) => {
  const { vault } = makeTestVault();
  setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [vault] });
  const live = Array.from({ length: itemCount }, (_, i) =>
    serverItem(encryptNewItem(vault, login(`Item ${i}`)).request),
  );
  const trash = Array.from({ length: trashed }, (_, i) =>
    serverItem(encryptNewItem(vault, login(`Trashed ${i}`)).request, {
      deletedAt: '2026-12-14T09:00:00Z',
    }),
  );
  setMockItems([...live, ...trash]);
  return { vault, live, trash };
};

describe('useDecryptedItems', () => {
  it('loads the ciphertext and returns decrypted view models', async () => {
    const { vault } = serveVault(2);

    const { result } = renderHook(() => useDecryptedItems(vault.id), { wrapper });

    expect(result.current.items).toEqual([]);
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    expect(result.current.isLoading).toBe(false);
    expect(result.current.vault?.id).toBe(vault.id);
    expect(
      result.current.items.map((i) => i.status === 'ok' && [i.payload.title, i.payload.password]),
    ).toEqual([
      ['Item 0', 'secret'],
      ['Item 1', 'secret'],
    ]);
  });

  it('marks one damaged item and keeps the list working', async () => {
    const { vault, live } = serveVault(3);
    const bytes = fromBase64(live[1].encryptedPayload);
    bytes[bytes.length - 20] ^= 0xff;
    setMockItems([live[0], { ...live[1], encryptedPayload: toBase64(bytes) }, live[2]]);

    const { result } = renderHook(() => useDecryptedItems(vault.id), { wrapper });

    await waitFor(() => expect(result.current.items).toHaveLength(3));
    expect(result.current.items.map((i) => i.status)).toEqual(['ok', 'failed', 'ok']);
    expect(result.current.items[1]).toMatchObject({ id: live[1].id, reason: 'decryption' });
    expect(result.current.isError).toBe(false);
  });

  it('lists the trash on request', async () => {
    const { vault } = serveVault(1, { trashed: 2 });

    const { result } = renderHook(() => useDecryptedItems(vault.id, { deleted: true }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.items).toHaveLength(2));
    expect(result.current.items.map((i) => i.status === 'ok' && i.payload.title)).toEqual([
      'Trashed 0',
      'Trashed 1',
    ]);
  });

  it('drops every decrypted item when the key ring locks', async () => {
    const { vault } = serveVault(2);
    const { result } = renderHook(() => useDecryptedItems(vault.id), { wrapper });
    await waitFor(() => expect(result.current.items).toHaveLength(2));

    act(() => keyRing.lock());

    await waitFor(() => expect(result.current.items).toEqual([]));
  });

  it('decrypts again after the next unlock', async () => {
    const { vault } = serveVault(2);
    const { result } = renderHook(() => useDecryptedItems(vault.id), { wrapper });
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    act(() => keyRing.lock());
    await waitFor(() => expect(result.current.items).toEqual([]));

    await act(() => unlockTestKeyRing());

    await waitFor(() => expect(result.current.items).toHaveLength(2));
    expect(result.current.items.every((i) => i.status === 'ok')).toBe(true);
  });

  it('says so when the caller has no such vault', async () => {
    serveVault(1);

    const { result } = renderHook(() => useDecryptedItems('99999999-9999-4999-8999-999999999999'), {
      wrapper,
    });

    await waitFor(() => expect(result.current.notFound).toBe(true));
    expect(result.current.items).toEqual([]);
    expect(result.current.isLoading).toBe(false);
  });

  it('needs the provider', () => {
    expect(() =>
      renderHook(() => useDecryptedItems('x'), {
        wrapper: ({ children }: PropsWithChildren) => (
          <Provider store={setupStore()}>{children}</Provider>
        ),
      }),
    ).toThrow(/VaultDataProvider/);
  });
});
