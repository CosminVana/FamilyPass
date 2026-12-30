import type { VaultResponse } from './slice';

export interface VaultList {
  data?: VaultResponse[];
  refetch: () => { unwrap: () => Promise<VaultResponse[]> };
}

export async function findVault(
  vaults: VaultList,
  vaultId: string,
): Promise<VaultResponse | undefined> {
  const loaded = vaults.data ?? (await vaults.refetch().unwrap());
  return loaded.find((vault) => vault.id === vaultId);
}
