import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keyRing } from '~/crypto';
import { api, setupStore, vaultsWithAnotherKey } from '~/store';
import { TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { makeTestVault } from '~/test/items';

describe('vaultsWithAnotherKey', () => {
  const vault = (id: string, currentKeyVersion: number) => ({ id, currentKeyVersion });

  it('names the vaults whose items and folders must be loaded again', () => {
    const before = [vault('a', 1), vault('b', 1), vault('gone', 1)];
    const after = [vault('a', 2), vault('b', 1), vault('new', 4)];

    expect(vaultsWithAnotherKey(before, after)).toEqual(['a']);
  });

  it('names none on the first load', () => {
    expect(vaultsWithAnotherKey(undefined, [vault('a', 2)])).toEqual([]);
  });
});

describe('a vault list with a new vault key', () => {
  beforeEach(() => unlockTestKeyRing());
  afterEach(() => keyRing.lock());

  it('drops the loaded items of that vault, and an unchanged list keeps them', async () => {
    const store = setupStore();
    const items = api.endpoints.items.select({ vaultId: TEST_VAULT_ID, deleted: false });
    const { vault } = makeTestVault();
    const list = (currentKeyVersion: number) =>
      store.dispatch(
        api.util.upsertQueryData('vaults', undefined, [{ ...vault, currentKeyVersion }]),
      );
    await store.dispatch(
      api.util.upsertQueryData('items', { vaultId: TEST_VAULT_ID, deleted: false }, []),
    );

    await list(1);
    await list(1);
    expect(items(store.getState()).data).toEqual([]);

    await list(2);
    await vi.waitFor(() => expect(items(store.getState()).data).toBeUndefined());
  });
});
