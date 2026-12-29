import type { ItemResponse, VaultResponse } from '~/store';

export interface EditBase {
  status: 'current' | 'changed';
  item: ItemResponse;
}

export async function editBase(
  vault: VaultResponse,
  item: ItemResponse,
  loadLatest: () => Promise<ItemResponse>,
): Promise<EditBase> {
  if (item.itemKeyVaultKeyVersion >= vault.currentKeyVersion) return { status: 'current', item };
  const latest = await loadLatest();
  return { status: latest.revision === item.revision ? 'current' : 'changed', item: latest };
}
