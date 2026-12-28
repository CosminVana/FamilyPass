import { renderHook, waitFor } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyRing } from '~/crypto';
import { encryptNewItem } from '~/features/VaultData';
import { type AccountKeysResponse, setupStore } from '~/store';
import { TEST_VAULT_ID, unlockTestKeyRing } from '~/test/crypto';
import { setMockServerAccount } from '~/test/handlers/account';
import { setMockItems } from '~/test/handlers/items';
import { makeTestVault, serverItem } from '~/test/items';

import { useVaultItemCounts } from '../useVaultItemCounts';
import { useVaultSummaries } from '../useVaultSummaries';

const OTHER_VAULT_ID = '99887766-5544-4332-8110-ffeeddccbbaa';

const wrapper = ({ children }: PropsWithChildren) => (
  <Provider store={setupStore({ auth: { status: 'signedIn' } })}>{children}</Provider>
);

beforeEach(() => unlockTestKeyRing());
afterEach(() => keyRing.lock());

describe('useVaultSummaries', () => {
  it('lists only active memberships and empties on lock', async () => {
    const mine = makeTestVault({ name: 'My vault', type: 'Personal' });
    const invited = makeTestVault({ id: OTHER_VAULT_ID, name: 'Invitation' });
    invited.vault.membership.status = 'Invited';
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [mine.vault, invited.vault] });

    const { result } = renderHook(() => useVaultSummaries(), { wrapper });

    await waitFor(() => expect(result.current.vaults.map((v) => v.name)).toEqual(['My vault']));

    keyRing.lock();
    await waitFor(() => expect(result.current.vaults).toEqual([]));
  });

  it('keeps a vault that fails its checks apart: listed as blocked, never usable', async () => {
    const mine = makeTestVault({ name: 'My vault', type: 'Personal' });
    const forged = makeTestVault({ id: OTHER_VAULT_ID, name: 'Forged', type: 'Personal' });
    setMockServerAccount({
      keys: {} as AccountKeysResponse,
      vaults: [mine.vault, { ...forged.vault, type: 'Shared' }],
    });

    const { result } = renderHook(() => useVaultSummaries(), { wrapper });

    await waitFor(() => expect(result.current.blocked).toHaveLength(1));
    expect(result.current.blocked[0]).toMatchObject({ id: OTHER_VAULT_ID, problem: 'mismatch' });
    expect(result.current.vaults.map((v) => v.id)).toEqual([TEST_VAULT_ID]);
    expect(result.current.usable.map((v) => v.id)).toEqual([TEST_VAULT_ID]);
  });
});

describe('useVaultItemCounts', () => {
  it('counts the live items of every usable vault, without decrypting them', async () => {
    const mine = makeTestVault({ name: 'My vault', type: 'Personal' });
    const shared = makeTestVault({ id: OTHER_VAULT_ID, name: 'Streaming' });
    setMockServerAccount({ keys: {} as AccountKeysResponse, vaults: [mine.vault, shared.vault] });
    setMockItems([
      serverItem(encryptNewItem(mine.vault, { type: 'note', title: 'One' }).request),
      serverItem(encryptNewItem(mine.vault, { type: 'note', title: 'Two' }).request),
    ]);

    const { result } = renderHook(() => useVaultItemCounts(), { wrapper });

    await waitFor(() => expect(result.current?.get(TEST_VAULT_ID)).toBe(2));
    expect(result.current?.get(OTHER_VAULT_ID)).toBe(0);
  });
});
