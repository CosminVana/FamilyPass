import { describe, expect, it, vi } from 'vitest';

import { findVault } from '../api/vaults/findVault';
import type { VaultResponse } from '../api/vaults/slice';

const vault = { id: 'known' } as VaultResponse;

const list = (data: VaultResponse[] | undefined, answer: Promise<VaultResponse[]>) => {
  const refetch = vi.fn(() => ({ unwrap: () => answer }));
  return { data, refetch };
};

describe('findVault', () => {
  it('uses the loaded vaults without asking the server again', async () => {
    const vaults = list([vault], Promise.resolve([]));

    expect(await findVault(vaults, 'known')).toBe(vault);
    expect(await findVault(vaults, 'other')).toBeUndefined();
    expect(vaults.refetch).not.toHaveBeenCalled();
  });

  it('waits for the vaults when they are not loaded yet', async () => {
    expect(await findVault(list(undefined, Promise.resolve([vault])), 'known')).toBe(vault);
  });

  it('fails instead of calling the vault missing when the vaults can not be loaded', async () => {
    const offline = new Error('offline');

    await expect(findVault(list(undefined, Promise.reject(offline)), 'known')).rejects.toBe(
      offline,
    );
  });
});
