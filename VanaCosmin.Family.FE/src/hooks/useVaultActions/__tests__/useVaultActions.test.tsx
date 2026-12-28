import { renderHook, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { summarizeVault } from '~/hooks/useVaultSummaries';
import { type AccountKeysResponse, setupStore } from '~/store';
import { unlockTestKeyRing } from '~/test/crypto';
import { getMockServerAccount, setMockServerAccount } from '~/test/handlers/account';
import { getMockCreatedVaults } from '~/test/handlers/vaults';
import { makeTestVault } from '~/test/items';

import { useVaultActions } from '../useVaultActions';

const wrapper = ({ children }: PropsWithChildren) => (
  <Provider store={setupStore({ auth: { status: 'signedIn' } })}>{children}</Provider>
);

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

const serve = (permission: 'View' | 'Edit' | 'Manage' = 'Manage') => {
  const shared = makeTestVault({ name: 'Streaming', permission });
  setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [shared.vault] });
  return summarizeVault(shared.vault);
};

describe('useVaultActions', () => {
  it('creates a vault whose key is in the key ring at once', async () => {
    setMockServerAccount({
      keys: { userId: keyRing.userId } as AccountKeysResponse,
      vaults: [],
    });
    const { result } = renderHook(() => useVaultActions(), { wrapper });

    const outcome = await result.current.create({ name: 'Car', hue: 'gold', icon: 'car' });

    expect(outcome.result).toBe('done');
    const vaultId = outcome.result === 'done' ? outcome.vaultId : '';
    expect(getMockCreatedVaults().map((vault) => vault.id)).toEqual([vaultId]);
    expect(keyRing.hasVaultKey(vaultId, 1)).toBe(true);
    const created = getMockServerAccount()?.vaults.find((vault) => vault.id === vaultId);
    const summary = created && summarizeVault(created);
    expect(summary).toMatchObject({ name: 'Car', hue: 'gold', icon: 'car', type: 'Shared' });
    expect(summary?.problem).toBeUndefined();
  });

  it('does not keep the key of a vault the API refused', async () => {
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [] });
    const { result } = renderHook(() => useVaultActions(), { wrapper });
    keyRing.lock();

    const outcome = await result.current.create({ name: 'Car', hue: 'gold', icon: 'car' });

    expect(outcome.result).toBe('locked');
    expect(getMockCreatedVaults()).toEqual([]);
  });

  it('renames a vault under its current key, keeping type and owner', async () => {
    const vault = serve();
    const { result } = renderHook(() => useVaultActions(), { wrapper });

    expect(await result.current.rename(vault, { name: 'Films', hue: 'plum', icon: 'tv' })).toBe(
      'done',
    );

    const saved = getMockServerAccount()!.vaults[0];
    const renamed = summarizeVault(saved);
    expect(renamed).toMatchObject({ name: 'Films', hue: 'plum', type: 'Shared' });
    expect(renamed.problem).toBeUndefined();
    expect(saved.rowVersion).not.toBe(vault.rowVersion);
  });

  it('reports a conflict when someone else changed the vault first', async () => {
    const vault = serve();
    const { result } = renderHook(() => useVaultActions(), { wrapper });

    const outcome = await result.current.rename(
      { ...vault, rowVersion: 'AAAAAAAAAAE=' },
      { name: 'Films', hue: 'plum', icon: 'tv' },
    );

    expect(outcome).toBe('conflict');
  });

  it('reports a rename or delete without Manage as forbidden', async () => {
    const vault = serve('Edit');
    const { result } = renderHook(() => useVaultActions(), { wrapper });

    expect(await result.current.rename(vault, { name: 'X', hue: 'rose', icon: 'tv' })).toBe(
      'forbidden',
    );
    expect(await result.current.remove(vault.id)).toBe('forbidden');
  });

  it('deletes a vault', async () => {
    const vault = serve();
    const { result } = renderHook(() => useVaultActions(), { wrapper });

    await waitFor(async () => expect(await result.current.remove(vault.id)).toBe('done'));
    expect(getMockServerAccount()?.vaults).toEqual([]);
  });
});
