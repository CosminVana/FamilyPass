import type { ItemResponse, VaultResponse } from '~/store';

import type { DecryptedItem } from './itemCrypto';
import type { KeyVersions, VaultDataEntry } from './vaultDataStore';

export const keyVersionsOf = (vaults: readonly VaultResponse[]): KeyVersions =>
  new Map(vaults.map((vault) => [vault.id, vault.currentKeyVersion]));

export const isBehind = (source: readonly ItemResponse[], keyVersions: KeyVersions) =>
  source.some((item) => {
    const version = keyVersions.get(item.vaultId);
    return version !== undefined && version !== item.itemKeyVaultKeyVersion;
  });

const sameCiphertext = (a: ItemResponse, b: ItemResponse) =>
  a.id === b.id &&
  a.vaultId === b.vaultId &&
  a.revision === b.revision &&
  a.itemKeyVaultKeyVersion === b.itemKeyVaultKeyVersion &&
  a.encryptedItemKey === b.encryptedItemKey &&
  a.encryptedPayload === b.encryptedPayload;

function withSource(item: DecryptedItem, source: ItemResponse): DecryptedItem {
  if (item.source === source) return item;
  if (item.status === 'failed') return { ...item, source };
  return {
    ...item,
    folderId: source.folderId,
    rowVersion: source.rowVersion,
    updatedAt: source.updatedAt,
    updatedByUserId: source.updatedByUserId,
    deletedAt: source.deletedAt,
    isFavorite: source.isFavorite,
    source,
  };
}

export function rebindEntry(
  entry: VaultDataEntry | undefined,
  source: ItemResponse[] | undefined,
  keyVersions: KeyVersions,
): VaultDataEntry | undefined {
  if (!entry || !source) return undefined;
  const sameKeys = entry.items.every(
    ({ vaultId }) => entry.keyVersions.get(vaultId) === keyVersions.get(vaultId),
  );
  if (!sameKeys) return undefined;
  if (entry.source === source) return entry;
  if (entry.items.length !== source.length) return undefined;

  const byId = new Map(source.map((item) => [item.id, item]));
  const items: DecryptedItem[] = [];
  for (const item of entry.items) {
    const next = byId.get(item.id);
    if (!next || !sameCiphertext(item.source, next)) return undefined;
    items.push(withSource(item, next));
  }
  return { source, keyVersions, items };
}
